import express from 'express';
import { Order } from '../models/Order.js';
import { PhysicalSale } from '../models/PhysicalSale.js';
import { Product } from '../models/Product.js';
import { ProductBatch } from '../models/ProductBatch.js';
import { Supplier } from '../models/Supplier.js';
import { SupplierInvoice } from '../models/SupplierInvoice.js';
import { User } from '../models/User.js';
import { requireAuth, requireStaff } from '../middleware/auth.js';
import { roundMoney } from '../utils/money.js';
import { buildSimplePdfBuffer } from '../utils/pdfExport.js';

const router = express.Router();
router.use(requireAuth, requireStaff);

function getDateWindow({ range = '30d', startDate, endDate }) {
  const now = new Date();
  let end = endDate ? new Date(endDate) : new Date(now);
  if (Number.isNaN(end.getTime())) end = new Date(now);
  end.setHours(23, 59, 59, 999);

  let start;
  if (range === 'custom' && startDate) {
    start = new Date(startDate);
    if (Number.isNaN(start.getTime())) {
      start = new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000);
    }
    start.setHours(0, 0, 0, 0);
  } else if (range === 'today') {
    start = new Date(now);
    start.setHours(0, 0, 0, 0);
  } else if (range === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  } else if (range === '7d') {
    start = new Date(end);
    start.setDate(end.getDate() - 6);
    start.setHours(0, 0, 0, 0);
  } else if (range === '90d') {
    start = new Date(end);
    start.setDate(end.getDate() - 89);
    start.setHours(0, 0, 0, 0);
  } else {
    start = new Date(end);
    start.setDate(end.getDate() - 29);
    start.setHours(0, 0, 0, 0);
  }

  return { start, end };
}

function isOrderCountedAsRevenue(order) {
  if (!order) return false;
  if (['cancelled', 'rejected'].includes(order.status)) return false;
  return order.status === 'delivered' || order.paymentStatus === 'paid';
}

function escapeCsvCell(val) {
  const s = String(val === undefined || val === null ? '' : val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsvString(headers, rows) {
  const headerLine = headers.map((h) => escapeCsvCell(h.label)).join(',');
  const dataLines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(row[h.key])).join(',')
  );
  return [headerLine, ...dataLines].join('\n');
}

async function computeSalesAnalytics({ range = '30d', startDate, endDate, category = 'All', paymentMethod = 'All', trendDays = 30 }) {
  const { start, end } = getDateWindow({ range, startDate, endDate });
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

  const safeTrendDays = [7, 30, 90].includes(Number(trendDays)) ? Number(trendDays) : 30;
  const trendStart = new Date(now);
  trendStart.setDate(now.getDate() - (safeTrendDays - 1));
  trendStart.setHours(0, 0, 0, 0);

  const minFetchDate = new Date(Math.min(start.getTime(), startOfMonth.getTime(), trendStart.getTime()));

  const [products, orders, physicalSales, totalCustomers, newCustomersInRange] = await Promise.all([
    Product.find().select('name category sku unit price costPrice stock').lean(),
    Order.find({ createdAt: { $gte: minFetchDate, $lte: end } }).lean(),
    PhysicalSale.find({ createdAt: { $gte: minFetchDate, $lte: end } }).lean(),
    User.countDocuments({ role: 'customer' }),
    User.countDocuments({ role: 'customer', createdAt: { $gte: start, $lte: end } }),
  ]);

  const productMap = new Map(products.map((p) => [String(p._id), p]));

  const filterItem = (item) => {
    const prod = productMap.get(String(item.product));
    const cat = prod?.category || 'Uncategorized';
    if (category && category !== 'All' && cat !== category) return false;
    return true;
  };

  // Summary today & this month (respecting payment/category exclusions cleanly, never double counting)
  let todaySalesRevenue = 0;
  let todayOrdersCount = 0;
  let monthRevenue = 0;

  for (const o of orders) {
    if (['cancelled', 'rejected'].includes(o.status)) continue;
    if (paymentMethod && paymentMethod !== 'All' && o.paymentMethod !== paymentMethod) continue;

    const matchingItems = (o.items || []).filter(filterItem);
    if (category !== 'All' && matchingItems.length === 0) continue;

    const orderRev =
      category === 'All'
        ? o.totalAmount
        : roundMoney(matchingItems.reduce((s, it) => s + (it.lineTotal || 0), 0));

    if (new Date(o.createdAt) >= startOfToday) {
      todayOrdersCount += 1;
      if (isOrderCountedAsRevenue(o)) {
        todaySalesRevenue = roundMoney(todaySalesRevenue + orderRev);
      }
    }
    if (new Date(o.createdAt) >= startOfMonth && isOrderCountedAsRevenue(o)) {
      monthRevenue = roundMoney(monthRevenue + orderRev);
    }
  }

  for (const ps of physicalSales) {
    if (paymentMethod && paymentMethod !== 'All' && ps.paymentMethod !== paymentMethod) continue;
    const matchingItems = (ps.items || []).filter(filterItem);
    if (category !== 'All' && matchingItems.length === 0) continue;

    const saleRev =
      category === 'All'
        ? ps.totalAmount
        : roundMoney(matchingItems.reduce((s, it) => s + (it.lineTotal || 0), 0));

    if (new Date(ps.createdAt) >= startOfToday) {
      todayOrdersCount += 1;
      todaySalesRevenue = roundMoney(todaySalesRevenue + saleRev);
    }
    if (new Date(ps.createdAt) >= startOfMonth) {
      monthRevenue = roundMoney(monthRevenue + saleRev);
    }
  }

  // Selected date-range analytics
  let rangeRevenue = 0;
  let rangeCost = 0;
  let rangeCompletedCount = 0;
  let cancelledCount = 0;
  let cancelledValue = 0;
  const paymentMethodMap = new Map();
  const productPerfMap = new Map();
  const categoryPerfMap = new Map();
  const customerOrderFreqMap = new Map();

  const recordPaymentMethod = (method, amount, countInc = 1) => {
    const key = method || 'Unknown';
    const cur = paymentMethodMap.get(key) || { method: key, revenue: 0, orders: 0 };
    cur.revenue = roundMoney(cur.revenue + amount);
    cur.orders += countInc;
    paymentMethodMap.set(key, cur);
  };

  const recordItems = (items) => {
    for (const item of items) {
      const prod = productMap.get(String(item.product));
      const cat = prod?.category || 'Uncategorized';
      if (category && category !== 'All' && cat !== category) continue;

      const qty = item.quantity || 0;
      const lineRev = roundMoney(item.lineTotal || (item.price || 0) * qty);
      const unitCost = Number(item.costPrice) > 0 ? Number(item.costPrice) : Number(prod?.costPrice || 0);
      const lineCost = roundMoney(unitCost * qty);
      const lineProfit = roundMoney(lineRev - lineCost);

      rangeCost = roundMoney(rangeCost + lineCost);

      const pKey = String(item.product || item.name);
      const pEntry = productPerfMap.get(pKey) || {
        productId: pKey,
        name: item.name,
        category: cat,
        unit: item.unit || prod?.unit || '',
        unitsSold: 0,
        revenue: 0,
        cost: 0,
        profit: 0,
      };
      pEntry.unitsSold += qty;
      pEntry.revenue = roundMoney(pEntry.revenue + lineRev);
      pEntry.cost = roundMoney(pEntry.cost + lineCost);
      pEntry.profit = roundMoney(pEntry.profit + lineProfit);
      productPerfMap.set(pKey, pEntry);

      const cEntry = categoryPerfMap.get(cat) || {
        category: cat,
        unitsSold: 0,
        revenue: 0,
        profit: 0,
      };
      cEntry.unitsSold += qty;
      cEntry.revenue = roundMoney(cEntry.revenue + lineRev);
      cEntry.profit = roundMoney(cEntry.profit + lineProfit);
      categoryPerfMap.set(cat, cEntry);
    }
  };

  // Trend series
  const trendMap = new Map();
  for (let i = 0; i < safeTrendDays; i++) {
    const d = new Date(trendStart);
    d.setDate(trendStart.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    trendMap.set(key, {
      date: key,
      orders: 0,
      revenue: 0,
      profit: 0,
    });
  }

  for (const o of orders) {
    const created = new Date(o.createdAt);
    const inRange = created >= start && created <= end;
    const inTrend = created >= trendStart && created <= end;
    if (paymentMethod && paymentMethod !== 'All' && o.paymentMethod !== paymentMethod) continue;

    if (['cancelled', 'rejected'].includes(o.status)) {
      if (inRange) {
        cancelledCount += 1;
        cancelledValue = roundMoney(cancelledValue + (o.totalAmount || 0));
      }
      continue;
    }

    const matchingItems = (o.items || []).filter(filterItem);
    if (category !== 'All' && matchingItems.length === 0) continue;

    if (inRange && o.customer) {
      const ck = String(o.customer);
      customerOrderFreqMap.set(ck, (customerOrderFreqMap.get(ck) || 0) + 1);
    }

    const countedRev = isOrderCountedAsRevenue(o);
    const rev =
      category === 'All'
        ? o.totalAmount
        : roundMoney(matchingItems.reduce((s, it) => s + (it.lineTotal || 0), 0));
    const itemCost = roundMoney(
      matchingItems.reduce((s, it) => {
        const prod = productMap.get(String(it.product));
        const uc = Number(it.costPrice) > 0 ? Number(it.costPrice) : Number(prod?.costPrice || 0);
        return s + uc * (it.quantity || 0);
      }, 0)
    );

    if (inTrend && countedRev) {
      const bucket = trendMap.get(created.toISOString().slice(0, 10));
      if (bucket) {
        bucket.orders += 1;
        bucket.revenue = roundMoney(bucket.revenue + rev);
        bucket.profit = roundMoney(bucket.profit + (rev - itemCost));
      }
    }

    if (inRange && countedRev) {
      rangeRevenue = roundMoney(rangeRevenue + rev);
      rangeCompletedCount += 1;
      recordPaymentMethod(o.paymentMethod, rev, 1);
      recordItems(o.items || []);
    }
  }

  for (const ps of physicalSales) {
    const created = new Date(ps.createdAt);
    const inRange = created >= start && created <= end;
    const inTrend = created >= trendStart && created <= end;
    if (paymentMethod && paymentMethod !== 'All' && ps.paymentMethod !== paymentMethod) continue;

    const matchingItems = (ps.items || []).filter(filterItem);
    if (category !== 'All' && matchingItems.length === 0) continue;

    const rev =
      category === 'All'
        ? ps.totalAmount
        : roundMoney(matchingItems.reduce((s, it) => s + (it.lineTotal || 0), 0));
    const itemCost = roundMoney(
      matchingItems.reduce((s, it) => {
        const prod = productMap.get(String(it.product));
        const uc = Number(it.costPrice) > 0 ? Number(it.costPrice) : Number(prod?.costPrice || 0);
        return s + uc * (it.quantity || 0);
      }, 0)
    );

    if (inTrend) {
      const bucket = trendMap.get(created.toISOString().slice(0, 10));
      if (bucket) {
        bucket.orders += 1;
        bucket.revenue = roundMoney(bucket.revenue + rev);
        bucket.profit = roundMoney(bucket.profit + (rev - itemCost));
      }
    }

    if (inRange) {
      rangeRevenue = roundMoney(rangeRevenue + rev);
      rangeCompletedCount += 1;
      recordPaymentMethod(ps.paymentMethod, rev, 1);
      recordItems(ps.items || []);
    }
  }

  const totalProfit = roundMoney(rangeRevenue - rangeCost);
  const profitMarginPct = rangeRevenue > 0 ? roundMoney((totalProfit / rangeRevenue) * 100) : 0;
  const averageOrderValue = rangeCompletedCount > 0 ? roundMoney(rangeRevenue / rangeCompletedCount) : 0;

  const activeOrderingCustomers = customerOrderFreqMap.size;
  const repeatOrderingCustomers = Array.from(customerOrderFreqMap.values()).filter((cnt) => cnt >= 2).length;
  const repeatPurchaseRatePct =
    activeOrderingCustomers > 0 ? roundMoney((repeatOrderingCustomers / activeOrderingCustomers) * 100) : 0;

  const bestSellingProducts = Array.from(productPerfMap.values())
    .sort((a, b) => b.revenue - a.revenue || b.unitsSold - a.unitsSold)
    .slice(0, 15);

  const bestPerformingCategories = Array.from(categoryPerfMap.values()).sort(
    (a, b) => b.revenue - a.revenue
  );

  return {
    filters: {
      range,
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
      category,
      paymentMethod,
      trendDays: safeTrendDays,
    },
    kpis: {
      totalSalesToday: todaySalesRevenue,
      totalOrdersToday: todayOrdersCount,
      totalRevenueThisMonth: monthRevenue,
      rangeRevenue,
      rangeCost,
      totalProfit,
      profitMarginPct,
      averageOrderValue,
      completedOrdersCount: rangeCompletedCount,
      cancelledOrdersCount: cancelledCount,
      cancelledOrdersValue: cancelledValue,
      totalCustomers,
      newCustomersInRange,
      repeatPurchaseRatePct,
    },
    bestSellingProducts,
    bestPerformingCategories,
    salesTrends: Array.from(trendMap.values()),
    revenueByPaymentMethod: Array.from(paymentMethodMap.values()),
  };
}

router.get('/sales', async (req, res, next) => {
  try {
    const data = await computeSalesAnalytics(req.query || {});
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.get('/customer-insights', async (req, res, next) => {
  try {
    const { startDate, endDate, category = 'All', area = '', range = '90d' } = req.query || {};
    const { start, end } = getDateWindow({ range, startDate, endDate });
    const areaLower = String(area || '').trim().toLowerCase();

    const [orders, products, customers] = await Promise.all([
      Order.find({
        createdAt: { $gte: start, $lte: end },
        status: { $nin: ['cancelled', 'rejected'] },
      })
        .sort({ createdAt: 1 })
        .lean(),
      Product.find().select('name category unit price stock lowStockThreshold').lean(),
      User.find({ role: 'customer' }).select('name phone createdAt savedAddress').lean(),
    ]);

    const productMap = new Map(products.map((p) => [String(p._id), p]));
    const rangeDays = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)));

    const filteredOrders = orders.filter((o) => {
      if (areaLower) {
        const addr = `${o.deliveryAddress?.fullAddress || ''} ${o.deliveryAddress?.landmark || ''} ${o.deliveryAddress?.pincode || ''}`.toLowerCase();
        if (!addr.includes(areaLower)) return false;
      }
      if (category && category !== 'All') {
        const hasCat = (o.items || []).some(
          (it) => (productMap.get(String(it.product))?.category || '') === category
        );
        if (!hasCat) return false;
      }
      return true;
    });

    const freqProductMap = new Map();
    const pairMap = new Map();
    const areaProductMap = new Map();
    const customerStatsMap = new Map();
    const gapSamplesDays = [];

    for (const o of filteredOrders) {
      const custId = String(o.customer);
      const cEntry = customerStatsMap.get(custId) || {
        customerId: custId,
        name: o.customerName,
        phoneMasked: o.customerPhone ? `******${o.customerPhone.slice(-4)}` : '',
        area: o.deliveryAddress?.landmark || o.deliveryAddress?.pincode || 'Pickup / Unspecified',
        orderCount: 0,
        lifetimeSpent: 0,
        orderDates: [],
        favoriteCategories: new Map(),
        lastOrderAt: null,
      };
      cEntry.orderCount += 1;
      cEntry.lifetimeSpent = roundMoney(cEntry.lifetimeSpent + (o.totalAmount || 0));
      cEntry.orderDates.push(new Date(o.createdAt));
      cEntry.lastOrderAt = new Date(o.createdAt);

      const matchingItems = (o.items || []).filter((it) => {
        if (category === 'All') return true;
        return (productMap.get(String(it.product))?.category || '') === category;
      });

      const orderArea = o.deliveryAddress?.landmark || o.deliveryAddress?.pincode || (o.fulfillmentType === 'pickup' ? 'Store Pickup' : 'Other Area');
      const uniqueProdIdsInOrder = [];

      for (const it of matchingItems) {
        const pid = String(it.product);
        const prod = productMap.get(pid);
        const cat = prod?.category || 'Uncategorized';
        uniqueProdIdsInOrder.push({ pid, name: it.name });

        cEntry.favoriteCategories.set(cat, (cEntry.favoriteCategories.get(cat) || 0) + (it.quantity || 1));

        const fp = freqProductMap.get(pid) || {
          productId: pid,
          name: it.name,
          category: cat,
          unit: it.unit,
          orderAppearances: 0,
          totalQuantity: 0,
          totalRevenue: 0,
        };
        fp.orderAppearances += 1;
        fp.totalQuantity += it.quantity || 0;
        fp.totalRevenue = roundMoney(fp.totalRevenue + (it.lineTotal || 0));
        freqProductMap.set(pid, fp);

        const aKey = `${orderArea}::${pid}`;
        const ap = areaProductMap.get(aKey) || {
          area: orderArea,
          productId: pid,
          productName: it.name,
          units: 0,
        };
        ap.units += it.quantity || 0;
        areaProductMap.set(aKey, ap);
      }

      // Pairwise co-occurrence ("frequently bought together")
      for (let i = 0; i < uniqueProdIdsInOrder.length; i++) {
        for (let j = i + 1; j < uniqueProdIdsInOrder.length; j++) {
          const [a, b] = [uniqueProdIdsInOrder[i], uniqueProdIdsInOrder[j]].sort((x, y) =>
            x.pid.localeCompare(y.pid)
          );
          if (a.pid === b.pid) continue;
          const pk = `${a.pid}__${b.pid}`;
          const existingPair = pairMap.get(pk) || {
            productA: a.name,
            productB: b.name,
            coOccurrences: 0,
          };
          existingPair.coOccurrences += 1;
          pairMap.set(pk, existingPair);
        }
      }

      customerStatsMap.set(custId, cEntry);
    }

    const repeatPatterns = [];
    const customerLtvList = [];
    const dormantCustomers = [];
    const offerSuggestions = [];
    const nowMs = Date.now();

    // Include customers who registered but also check those in customerStatsMap
    for (const c of customerStatsMap.values()) {
      c.orderDates.sort((a, b) => a - b);
      let avgDaysBetween = null;
      if (c.orderDates.length >= 2) {
        const gaps = [];
        for (let i = 1; i < c.orderDates.length; i++) {
          const d = (c.orderDates[i] - c.orderDates[i - 1]) / (24 * 60 * 60 * 1000);
          gaps.push(d);
          gapSamplesDays.push(d);
        }
        avgDaysBetween = roundMoney(gaps.reduce((s, v) => s + v, 0) / gaps.length);
        repeatPatterns.push({
          customerName: c.name,
          orderCount: c.orderCount,
          avgDaysBetweenOrders: avgDaysBetween,
          lifetimeSpent: c.lifetimeSpent,
        });
      }

      const daysSinceLastOrder = c.lastOrderAt
        ? Math.floor((nowMs - c.lastOrderAt.getTime()) / (24 * 60 * 60 * 1000))
        : null;

      let topCategory = 'Groceries';
      let topCatScore = -1;
      for (const [cat, score] of c.favoriteCategories.entries()) {
        if (score > topCatScore) {
          topCatScore = score;
          topCategory = cat;
        }
      }

      customerLtvList.push({
        customerId: c.customerId,
        name: c.name,
        phoneMasked: c.phoneMasked,
        area: c.area,
        orderCount: c.orderCount,
        lifetimeSpent: c.lifetimeSpent,
        avgDaysBetweenOrders: avgDaysBetween,
        daysSinceLastOrder,
        topCategory,
      });

      if (daysSinceLastOrder !== null && daysSinceLastOrder >= 14) {
        dormantCustomers.push({
          customerId: c.customerId,
          name: c.name,
          phoneMasked: c.phoneMasked,
          daysSinceLastOrder,
          lifetimeSpent: c.lifetimeSpent,
          topCategory,
        });
        offerSuggestions.push({
          customerName: c.name,
          reason: `Inactive for ${daysSinceLastOrder} days (usually buys ${topCategory})`,
          suggestedOffer: `Win-back SMS: Extra 5% off on ${topCategory} essentials at Mahesh Kirana!`,
        });
      } else if (c.orderCount >= 3) {
        offerSuggestions.push({
          customerName: c.name,
          reason: `Loyal repeat buyer (${c.orderCount} orders, ₹${c.lifetimeSpent})`,
          suggestedOffer: `Loyalty perk: Free delivery or bundle discount on ${topCategory}.`,
        });
      }
    }

    // Customers with zero orders since registration (> 14 days ago)
    for (const reg of customers) {
      const id = String(reg._id);
      if (!customerStatsMap.has(id)) {
        const regDays = Math.floor((nowMs - new Date(reg.createdAt).getTime()) / (24 * 60 * 60 * 1000));
        if (regDays >= 14) {
          dormantCustomers.push({
            customerId: id,
            name: reg.name,
            phoneMasked: reg.phone ? `******${reg.phone.slice(-4)}` : '',
            daysSinceLastOrder: regDays,
            lifetimeSpent: 0,
            topCategory: 'First Order Welcome',
          });
        }
      }
    }

    const avgOverallDaysBetweenOrders =
      gapSamplesDays.length > 0
        ? roundMoney(gapSamplesDays.reduce((s, d) => s + d, 0) / gapSamplesDays.length)
        : null;

    // Restock & future demand velocity estimates
    const demandAndRestockEstimates = products
      .filter((p) => category === 'All' || p.category === category)
      .map((p) => {
        const freq = freqProductMap.get(String(p._id));
        const unitsSold = freq?.totalQuantity || 0;
        const dailyVelocity = roundMoney(unitsSold / rangeDays);
        const estimatedNext14DaysDemand = Math.ceil(dailyVelocity * 14);
        const recommendedReorderQty = Math.max(
          0,
          estimatedNext14DaysDemand + (p.lowStockThreshold || 5) - (p.stock || 0)
        );
        return {
          productId: p._id,
          name: p.name,
          category: p.category,
          unit: p.unit,
          currentStock: p.stock,
          lowStockThreshold: p.lowStockThreshold,
          historicalUnitsSold: unitsSold,
          estimatedDailyVelocity: dailyVelocity,
          estimated14DayDemand: estimatedNext14DaysDemand,
          recommendedRestockQty: recommendedReorderQty,
          isEstimate: true,
        };
      })
      .filter((x) => x.recommendedRestockQty > 0 || x.historicalUnitsSold > 0)
      .sort((a, b) => b.recommendedRestockQty - a.recommendedRestockQty || b.estimatedDailyVelocity - a.estimatedDailyVelocity)
      .slice(0, 15);

    const popularByAreaMap = new Map();
    for (const ap of areaProductMap.values()) {
      if (!popularByAreaMap.has(ap.area)) popularByAreaMap.set(ap.area, []);
      popularByAreaMap.get(ap.area).push(ap);
    }
    const popularByArea = Array.from(popularByAreaMap.entries()).map(([areaName, list]) => ({
      area: areaName,
      topProducts: list.sort((a, b) => b.units - a.units).slice(0, 5),
    }));

    return res.json({
      estimateDisclaimer:
        'Demand forecasts and restock recommendations are statistical estimates derived from historical order velocity — not guaranteed future demand.',
      filters: {
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        category,
        area,
      },
      frequentlyPurchasedProducts: Array.from(freqProductMap.values())
        .sort((a, b) => b.orderAppearances - a.orderAppearances || b.totalQuantity - a.totalQuantity)
        .slice(0, 15),
      frequentlyBoughtTogether: Array.from(pairMap.values())
        .sort((a, b) => b.coOccurrences - a.coOccurrences)
        .slice(0, 10),
      repeatSummary: {
        repeatCustomerCount: repeatPatterns.length,
        avgDaysBetweenOrders: avgOverallDaysBetweenOrders,
        customers: repeatPatterns.sort((a, b) => b.orderCount - a.orderCount).slice(0, 15),
      },
      popularByArea,
      demandAndRestockEstimates,
      dormantCustomers: dormantCustomers.sort((a, b) => b.daysSinceLastOrder - a.daysSinceLastOrder).slice(0, 20),
      offerSuggestions: offerSuggestions.slice(0, 15),
      customerLifetimeRanking: customerLtvList.sort((a, b) => b.lifetimeSpent - a.lifetimeSpent).slice(0, 25),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/export', async (req, res, next) => {
  try {
    const { type = 'sales', format = 'csv' } = req.query || {};

    let title = 'Mahesh Kirana Report';
    let subtitle = '';
    let headers = [];
    let rows = [];

    if (type === 'inventory') {
      title = 'Inventory Stock & Valuation Report';
      const products = await Product.find().sort({ category: 1, name: 1 });
      headers = [
        { key: 'name', label: 'Product', width: 22 },
        { key: 'sku', label: 'SKU', width: 10 },
        { key: 'category', label: 'Category', width: 14 },
        { key: 'stock', label: 'Avail', width: 6 },
        { key: 'reserved', label: 'Resv', width: 6 },
        { key: 'costPrice', label: 'Cost', width: 7 },
        { key: 'price', label: 'Sell', width: 7 },
        { key: 'status', label: 'Status', width: 12 },
      ];
      rows = products.map((p) => ({
        name: p.name,
        sku: p.sku || '-',
        category: p.category,
        stock: p.stock,
        reserved: p.reservedStock || 0,
        costPrice: p.costPrice || 0,
        price: p.price,
        status: p.stockStatus,
      }));
    } else if (type === 'expiry') {
      title = 'Product Expiry & Batch Report';
      const batches = await ProductBatch.find({ remainingQuantity: { $gt: 0 } })
        .populate('product', 'name sku unit')
        .sort({ expiryDate: 1 })
        .lean();
      headers = [
        { key: 'product', label: 'Product', width: 22 },
        { key: 'batchNumber', label: 'Batch', width: 14 },
        { key: 'remaining', label: 'Qty', width: 6 },
        { key: 'expiryDate', label: 'Expiry', width: 12 },
        { key: 'status', label: 'Status', width: 12 },
        { key: 'discount', label: 'Discount', width: 12 },
      ];
      rows = batches.map((b) => ({
        product: b.product?.name || '-',
        batchNumber: b.batchNumber,
        remaining: b.remainingQuantity,
        expiryDate: new Date(b.expiryDate).toISOString().slice(0, 10),
        status: b.status,
        discount:
          b.nearExpiryDiscount?.status === 'approved'
            ? `${b.nearExpiryDiscount.discountPercent}%`
            : b.nearExpiryDiscount?.status || 'none',
      }));
    } else if (type === 'suppliers') {
      title = 'Supplier Invoices & Outstanding Report';
      const [suppliers, invoices] = await Promise.all([
        Supplier.find().lean(),
        SupplierInvoice.find().sort({ createdAt: -1 }).lean(),
      ]);
      const supMap = new Map(suppliers.map((s) => [String(s._id), s]));
      headers = [
        { key: 'invoiceNumber', label: 'Invoice', width: 14 },
        { key: 'supplier', label: 'Supplier', width: 20 },
        { key: 'amount', label: 'Total', width: 10 },
        { key: 'paid', label: 'Paid', width: 10 },
        { key: 'balance', label: 'Balance', width: 10 },
        { key: 'status', label: 'Status', width: 10 },
      ];
      rows = invoices.map((inv) => ({
        invoiceNumber: inv.invoiceNumber,
        supplier: supMap.get(String(inv.supplier))?.name || inv.supplierName,
        amount: inv.amount,
        paid: inv.paidAmount,
        balance: roundMoney(inv.amount - inv.paidAmount),
        status: inv.status,
      }));
    } else {
      title = 'Sales & Profit Analytics Report';
      const analytics = await computeSalesAnalytics(req.query || {});
      subtitle = `Period: ${analytics.filters.startDate} to ${analytics.filters.endDate} | Revenue: Rs ${analytics.kpis.rangeRevenue} | Profit: Rs ${analytics.kpis.totalProfit} (${analytics.kpis.profitMarginPct}%)`;
      headers = [
        { key: 'name', label: 'Product', width: 22 },
        { key: 'category', label: 'Category', width: 15 },
        { key: 'unitsSold', label: 'Units', width: 7 },
        { key: 'revenue', label: 'Revenue', width: 11 },
        { key: 'cost', label: 'Cost', width: 11 },
        { key: 'profit', label: 'Profit', width: 11 },
      ];
      rows = analytics.bestSellingProducts;
    }

    if (format === 'pdf') {
      const pdfBuf = buildSimplePdfBuffer({ title, subtitle, columns: headers, rows });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="mahesh-kirana-${type}-report.pdf"`);
      return res.send(pdfBuf);
    }

    const csvText = toCsvString(headers, rows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="mahesh-kirana-${type}-report.csv"`);
    return res.send(csvText);
  } catch (err) {
    return next(err);
  }
});

export default router;


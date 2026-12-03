import express from 'express';
import crypto from 'node:crypto';
import { Product } from '../models/Product.js';
import { ProductBatch } from '../models/ProductBatch.js';
import { Order } from '../models/Order.js';
import { InventoryLog } from '../models/InventoryLog.js';
import { PhysicalSale } from '../models/PhysicalSale.js';
import { requireAuth, requireStaff } from '../middleware/auth.js';
import { reserveBatchStock } from '../utils/stockService.js';
import { roundMoney } from '../utils/money.js';
import { normalizeIndianPhone } from '../utils/phone.js';
import { broadcastEvent } from '../utils/sse.js';

const router = express.Router();

router.use(requireAuth, requireStaff);

router.get('/summary', async (_req, res, next) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const sevenDaysAgo = new Date(startOfToday);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

    const [products, todayOrders, todayPhysicalSales, recentOrders, recentPhysical] = await Promise.all([
      Product.find().sort({ stock: 1, name: 1 }),
      Order.find({
        createdAt: { $gte: startOfToday },
        status: { $nin: ['cancelled', 'rejected'] },
      }),
      PhysicalSale.find({
        createdAt: { $gte: startOfToday },
      }),
      Order.find({
        createdAt: { $gte: sevenDaysAgo },
        status: { $nin: ['cancelled', 'rejected'] },
      }),
      PhysicalSale.find({
        createdAt: { $gte: sevenDaysAgo },
      }),
    ]);

    const totalProducts = products.length;
    const totalStockUnits = products.reduce((sum, p) => sum + p.stock, 0);
    const totalReservedUnits = products.reduce((sum, p) => sum + (p.reservedStock || 0), 0);
    const totalExpiredUnits = products.reduce((sum, p) => sum + (p.expiredStock || 0), 0);
    const lowStockProducts = products.filter((p) => p.isAvailable && p.stock > 0 && p.stock <= p.lowStockThreshold);
    const outOfStockProducts = products.filter((p) => !p.isAvailable || p.stock <= 0);

    const now = new Date();
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const [nearExpiryCount, expiredBatchCount] = await Promise.all([
      ProductBatch.countDocuments({
        status: 'active',
        remainingQuantity: { $gt: 0 },
        expiryDate: { $gt: now, $lte: in7Days },
      }),
      ProductBatch.countDocuments({
        status: 'expired',
        remainingQuantity: { $gt: 0 },
      }),
    ]);

    const pendingOrdersCount = await Order.countDocuments({
      status: { $in: ['placed', 'accepted', 'preparing', 'ready_for_delivery', 'ready_for_pickup', 'out_for_delivery'] },
    });

    const todayOnlineOrdersCount = todayOrders.length;
    const todayOnlineRevenue = todayOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const todayPhysicalSalesCount = todayPhysicalSales.length;
    const todayPhysicalRevenue = todayPhysicalSales.reduce((sum, s) => sum + s.totalAmount, 0);

    // 7-day daily sales report
    const dailyMap = new Map();
    for (let i = 0; i < 7; i++) {
      const d = new Date(sevenDaysAgo);
      d.setDate(sevenDaysAgo.getDate() + i);
      const key = d.toISOString().slice(0, 10);
      dailyMap.set(key, {
        date: key,
        onlineOrders: 0,
        onlineRevenue: 0,
        physicalSales: 0,
        physicalRevenue: 0,
        totalRevenue: 0,
      });
    }

    for (const o of recentOrders) {
      const key = o.createdAt.toISOString().slice(0, 10);
      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.onlineOrders += 1;
        bucket.onlineRevenue += o.totalAmount;
        bucket.totalRevenue += o.totalAmount;
      }
    }

    for (const s of recentPhysical) {
      const key = s.createdAt.toISOString().slice(0, 10);
      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.physicalSales += 1;
        bucket.physicalRevenue += s.totalAmount;
        bucket.totalRevenue += s.totalAmount;
      }
    }

    return res.json({
      inventory: {
        totalProducts,
        totalStockUnits,
        totalReservedUnits,
        totalExpiredUnits,
        nearExpiryCount,
        expiredBatchCount,
        lowStockCount: lowStockProducts.length,
        outOfStockCount: outOfStockProducts.length,
        lowStockProducts,
        outOfStockProducts,
      },
      orders: {
        pendingOrdersCount,
        todayOnlineOrdersCount,
        todayOnlineRevenue,
        todayPhysicalSalesCount,
        todayPhysicalRevenue,
        todayCombinedRevenue: todayOnlineRevenue + todayPhysicalRevenue,
      },
      weeklyReport: Array.from(dailyMap.values()),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/history', async (req, res, next) => {
  try {
    const { action, productId, search, limit = 100 } = req.query;
    const filter = {};
    if (action && action !== 'all') filter.action = action;
    if (productId) filter.product = productId;
    if (search && String(search).trim()) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ productName: regex }, { referenceId: regex }, { note: regex }];
    }

    const logs = await InventoryLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(Math.min(Number(limit) || 100, 300));

    return res.json({ logs });
  } catch (err) {
    return next(err);
  }
});

router.get('/physical-sales', async (_req, res, next) => {
  try {
    const sales = await PhysicalSale.find().sort({ createdAt: -1 }).limit(100);
    return res.json({ sales });
  } catch (err) {
    return next(err);
  }
});

router.post('/physical-sales', async (req, res, next) => {
  try {
    const { items = [], paymentMethod = 'Cash', customerPhone = '', note = '' } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Please add at least one product to record a shop sale.' });
    }
    if (!['Cash', 'UPI'].includes(paymentMethod)) {
      return res.status(400).json({ message: 'Payment method must be Cash or UPI.' });
    }

    let cleanPhone = '';
    if (customerPhone && String(customerPhone).trim()) {
      const normalized = normalizeIndianPhone(customerPhone);
      if (!normalized) {
        return res.status(400).json({ message: 'Customer phone must be a valid 10-digit Indian number.' });
      }
      cleanPhone = normalized;
    }

    const consolidated = new Map();
    for (const item of items) {
      const productId = String(item.productId || '');
      const quantity = Number(item.quantity);
      if (!productId || !Number.isInteger(quantity) || quantity < 1) {
        return res.status(400).json({ message: 'Each item must have a valid product and positive quantity.' });
      }
      consolidated.set(productId, (consolidated.get(productId) || 0) + quantity);
    }

    const requestedItems = Array.from(consolidated.entries()).map(([productId, quantity]) => ({
      productId,
      quantity,
    }));

    const receiptNumber = `POS-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const reserved = await reserveBatchStock({
      requestedItems,
      action: 'physical_sale',
      referenceId: receiptNumber,
      note: note ? `Walk-in sale: ${note}` : `Walk-in physical shop sale (${paymentMethod})`,
      performedBy: req.user._id,
      performedByName: req.user.name,
      requireAvailable: false,
    });

    const saleItems = reserved.map(({ product, quantity, costPrice, batchAllocations }) => ({
      product: product._id,
      name: product.name,
      unit: product.unit,
      price: roundMoney(product.price),
      costPrice: roundMoney(costPrice || product.costPrice || 0),
      quantity,
      lineTotal: roundMoney(product.price * quantity),
      batchAllocations: batchAllocations || [],
    }));

    const totalAmount = roundMoney(saleItems.reduce((sum, i) => sum + i.lineTotal, 0));

    const sale = await PhysicalSale.create({
      receiptNumber,
      items: saleItems,
      totalAmount,
      paymentMethod,
      customerPhone: cleanPhone,
      note: String(note || '').trim(),
      recordedBy: req.user._id,
    });

    broadcastEvent('products_updated', { action: 'physical_sale', receiptNumber });
    return res.status(201).json({ sale });
  } catch (err) {
    return next(err);
  }
});

export default router;


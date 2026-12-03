import express from 'express';
import crypto from 'node:crypto';
import { Supplier } from '../models/Supplier.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { SupplierInvoice } from '../models/SupplierInvoice.js';
import { Product } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { InventoryLog } from '../models/InventoryLog.js';
import { requireAuth, requireAdmin, requireStaff } from '../middleware/auth.js';
import { normalizeIndianPhone } from '../utils/phone.js';
import { addStockBatch } from '../utils/stockService.js';
import { roundMoney } from '../utils/money.js';
import { broadcastEvent } from '../utils/sse.js';

const router = express.Router();
router.use(requireAuth, requireStaff);

function generatePoNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `PO-${datePart}-${randPart}`;
}

function generateReceiptNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `GRN-${datePart}-${randPart}`;
}

// ---------- Suppliers ----------

router.get('/', async (_req, res, next) => {
  try {
    const [suppliers, pos, invoices] = await Promise.all([
      Supplier.find().populate('suppliedProducts.product', 'name sku unit price costPrice stock').sort({ isActive: -1, name: 1 }).lean(),
      PurchaseOrder.find({ status: { $ne: 'cancelled' } }).select('supplier totalAmount status').lean(),
      SupplierInvoice.find().select('supplier amount paidAmount status dueDate').lean(),
    ]);

    const poTotalsMap = new Map();
    for (const po of pos) {
      const k = String(po.supplier);
      const cur = poTotalsMap.get(k) || { poCount: 0, totalPurchased: 0 };
      cur.poCount += 1;
      cur.totalPurchased = roundMoney(cur.totalPurchased + (po.totalAmount || 0));
      poTotalsMap.set(k, cur);
    }

    const invTotalsMap = new Map();
    for (const inv of invoices) {
      const k = String(inv.supplier);
      const cur = invTotalsMap.get(k) || { invoicedTotal: 0, paidTotal: 0, outstandingTotal: 0 };
      cur.invoicedTotal = roundMoney(cur.invoicedTotal + (inv.amount || 0));
      cur.paidTotal = roundMoney(cur.paidTotal + (inv.paidAmount || 0));
      cur.outstandingTotal = roundMoney(cur.outstandingTotal + Math.max(0, (inv.amount || 0) - (inv.paidAmount || 0)));
      invTotalsMap.set(k, cur);
    }

    const enriched = suppliers.map((s) => ({
      ...s,
      metrics: {
        ...(poTotalsMap.get(String(s._id)) || { poCount: 0, totalPurchased: 0 }),
        ...(invTotalsMap.get(String(s._id)) || { invoicedTotal: 0, paidTotal: 0, outstandingTotal: 0 }),
      },
    }));

    return res.json({ suppliers: enriched });
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const {
      name,
      companyName = '',
      phone,
      email = '',
      address = '',
      gstNumber = '',
      paymentTerms = 'On Delivery',
      suppliedProducts = [],
      notes = '',
    } = req.body || {};

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ message: 'Supplier name is required.' });
    }
    const cleanPhone = normalizeIndianPhone(phone);
    if (!cleanPhone) {
      return res.status(400).json({ message: 'Valid 10-digit Indian phone number is required.' });
    }

    const cleanSupplied = Array.isArray(suppliedProducts)
      ? suppliedProducts
          .filter((sp) => sp?.product)
          .map((sp) => ({
            product: sp.product,
            sku: String(sp.sku || '').trim(),
            defaultPurchasePrice: roundMoney(sp.defaultPurchasePrice || 0),
          }))
      : [];

    const supplier = await Supplier.create({
      name: String(name).trim(),
      companyName: String(companyName || '').trim(),
      phone: cleanPhone,
      email: String(email || '').trim().toLowerCase(),
      address: String(address || '').trim(),
      gstNumber: String(gstNumber || '').trim().toUpperCase(),
      paymentTerms: String(paymentTerms || 'On Delivery').trim(),
      suppliedProducts: cleanSupplied,
      notes: String(notes || '').trim(),
    });

    return res.status(201).json({ supplier });
  } catch (err) {
    return next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) {
      return res.status(404).json({ message: 'Supplier not found.' });
    }
    const {
      name,
      companyName,
      phone,
      email,
      address,
      gstNumber,
      paymentTerms,
      suppliedProducts,
      isActive,
      notes,
    } = req.body || {};

    if (name !== undefined) {
      if (String(name).trim().length < 2) {
        return res.status(400).json({ message: 'Supplier name is required.' });
      }
      supplier.name = String(name).trim();
    }
    if (companyName !== undefined) supplier.companyName = String(companyName).trim();
    if (phone !== undefined) {
      const cleanPhone = normalizeIndianPhone(phone);
      if (!cleanPhone) {
        return res.status(400).json({ message: 'Valid 10-digit Indian phone number is required.' });
      }
      supplier.phone = cleanPhone;
    }
    if (email !== undefined) supplier.email = String(email).trim().toLowerCase();
    if (address !== undefined) supplier.address = String(address).trim();
    if (gstNumber !== undefined) supplier.gstNumber = String(gstNumber).trim().toUpperCase();
    if (paymentTerms !== undefined) supplier.paymentTerms = String(paymentTerms).trim();
    if (notes !== undefined) supplier.notes = String(notes).trim();
    if (typeof isActive === 'boolean') supplier.isActive = isActive;
    if (Array.isArray(suppliedProducts)) {
      supplier.suppliedProducts = suppliedProducts
        .filter((sp) => sp?.product)
        .map((sp) => ({
          product: sp.product,
          sku: String(sp.sku || '').trim(),
          defaultPurchasePrice: roundMoney(sp.defaultPurchasePrice || 0),
        }));
    }

    await supplier.save();
    return res.json({ supplier });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/status', async (req, res, next) => {
  try {
    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) {
      return res.status(404).json({ message: 'Supplier not found.' });
    }
    supplier.isActive =
      req.body?.isActive !== undefined ? Boolean(req.body.isActive) : !supplier.isActive;
    await supplier.save();
    return res.json({ supplier });
  } catch (err) {
    return next(err);
  }
});

// ---------- Low-Stock Purchase Suggestions ----------

router.get('/purchase-suggestions', async (_req, res, next) => {
  try {
    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    const [products, recentOrders, suppliers] = await Promise.all([
      Product.find().sort({ stock: 1, name: 1 }).lean(),
      Order.find({
        createdAt: { $gte: fourteenDaysAgo },
        status: { $nin: ['cancelled', 'rejected'] },
      })
        .select('items')
        .lean(),
      Supplier.find({ isActive: true }).select('name companyName suppliedProducts').lean(),
    ]);

    const sold14Map = new Map();
    for (const o of recentOrders) {
      for (const it of o.items || []) {
        const pid = String(it.product);
        sold14Map.set(pid, (sold14Map.get(pid) || 0) + (it.quantity || 0));
      }
    }

    const supplierByProduct = new Map();
    for (const sup of suppliers) {
      for (const sp of sup.suppliedProducts || []) {
        const pid = String(sp.product);
        if (!supplierByProduct.has(pid)) {
          supplierByProduct.set(pid, {
            supplierId: sup._id,
            supplierName: sup.name,
            defaultPurchasePrice: sp.defaultPurchasePrice || 0,
          });
        }
      }
    }

    const suggestions = products
      .filter((p) => {
        const sold14 = sold14Map.get(String(p._id)) || 0;
        const threshold = p.lowStockThreshold ?? 5;
        return p.stock <= threshold || p.stock < sold14;
      })
      .map((p) => {
        const sold14 = sold14Map.get(String(p._id)) || 0;
        const targetStock = Math.max((p.lowStockThreshold ?? 5) * 3, sold14 * 2, 10);
        const suggestedOrderQty = Math.max(1, targetStock - (p.stock || 0));
        const supMatch = supplierByProduct.get(String(p._id)) || null;
        return {
          productId: p._id,
          name: p.name,
          sku: p.sku || '',
          category: p.category,
          unit: p.unit,
          currentStock: p.stock,
          lowStockThreshold: p.lowStockThreshold ?? 5,
          soldLast14Days: sold14,
          suggestedOrderQty,
          suggestedPurchasePrice: supMatch?.defaultPurchasePrice || p.costPrice || 0,
          preferredSupplier: supMatch,
        };
      });

    return res.json({ suggestions });
  } catch (err) {
    return next(err);
  }
});

// ---------- Purchase Orders ----------

router.get('/purchase-orders', async (req, res, next) => {
  try {
    const { status, supplierId } = req.query || {};
    const filter = {};
    if (status && status !== 'all') filter.status = status;
    if (supplierId) filter.supplier = supplierId;

    const purchaseOrders = await PurchaseOrder.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.json({ purchaseOrders });
  } catch (err) {
    return next(err);
  }
});

router.post('/purchase-orders', async (req, res, next) => {
  try {
    const { supplierId, items = [], expectedDeliveryDate = null, notes = '' } = req.body || {};
    if (!supplierId) {
      return res.status(400).json({ message: 'Please select a supplier.' });
    }
    const supplier = await Supplier.findById(supplierId);
    if (!supplier || !supplier.isActive) {
      return res.status(400).json({ message: 'Selected supplier is missing or inactive.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Add at least one product to the purchase order.' });
    }

    const dbProducts = await Product.find({
      _id: { $in: items.map((i) => i.productId) },
    }).lean();
    const productMap = new Map(dbProducts.map((p) => [String(p._id), p]));

    const poItems = [];
    for (const raw of items) {
      const prod = productMap.get(String(raw.productId));
      if (!prod) {
        return res.status(404).json({ message: 'One or more products in purchase order do not exist.' });
      }
      const qty = Number(raw.orderedQuantity);
      const price = roundMoney(raw.purchasePrice);
      if (!Number.isInteger(qty) || qty < 1) {
        return res.status(400).json({ message: `Ordered quantity for ${prod.name} must be at least 1.` });
      }
      if (!Number.isFinite(price) || price < 0) {
        return res.status(400).json({ message: `Purchase price for ${prod.name} must be 0 or greater.` });
      }
      poItems.push({
        product: prod._id,
        productName: prod.name,
        sku: prod.sku || '',
        unit: prod.unit,
        orderedQuantity: qty,
        receivedQuantity: 0,
        purchasePrice: price,
        lineTotal: roundMoney(qty * price),
      });
    }

    const totalAmount = roundMoney(poItems.reduce((s, it) => s + it.lineTotal, 0));
    const parsedExpected = expectedDeliveryDate ? new Date(expectedDeliveryDate) : null;

    const po = await PurchaseOrder.create({
      poNumber: generatePoNumber(),
      supplier: supplier._id,
      supplierName: supplier.name,
      companyName: supplier.companyName || '',
      status: 'draft',
      items: poItems,
      totalAmount,
      expectedDeliveryDate: parsedExpected && !Number.isNaN(parsedExpected.getTime()) ? parsedExpected : null,
      notes: String(notes || '').trim(),
      createdBy: req.user._id,
      createdByName: req.user.name,
    });

    return res.status(201).json({ purchaseOrder: po });
  } catch (err) {
    return next(err);
  }
});

router.put('/purchase-orders/:id', async (req, res, next) => {
  try {
    const po = await PurchaseOrder.findById(req.params.id);
    if (!po) {
      return res.status(404).json({ message: 'Purchase order not found.' });
    }
    if (!['draft', 'approved'].includes(po.status)) {
      return res.status(400).json({ message: 'Only draft or un-sent purchase orders can be edited.' });
    }

    const { items, expectedDeliveryDate, notes } = req.body || {};
    if (Array.isArray(items) && items.length > 0) {
      const dbProducts = await Product.find({
        _id: { $in: items.map((i) => i.productId) },
      }).lean();
      const productMap = new Map(dbProducts.map((p) => [String(p._id), p]));

      const updatedItems = [];
      for (const raw of items) {
        const prod = productMap.get(String(raw.productId));
        if (!prod) {
          return res.status(404).json({ message: 'Product not found.' });
        }
        const qty = Number(raw.orderedQuantity);
        const price = roundMoney(raw.purchasePrice);
        if (!Number.isInteger(qty) || qty < 1 || !Number.isFinite(price) || price < 0) {
          return res.status(400).json({ message: 'Invalid quantity or purchase price.' });
        }
        updatedItems.push({
          product: prod._id,
          productName: prod.name,
          sku: prod.sku || '',
          unit: prod.unit,
          orderedQuantity: qty,
          receivedQuantity: 0,
          purchasePrice: price,
          lineTotal: roundMoney(qty * price),
        });
      }
      po.items = updatedItems;
      po.totalAmount = roundMoney(updatedItems.reduce((s, it) => s + it.lineTotal, 0));
      // Editing items after approval resets approval so admin re-approves
      if (po.status === 'approved') {
        po.status = 'draft';
        po.approvedBy = null;
        po.approvedByName = '';
        po.approvedAt = null;
      }
    }

    if (expectedDeliveryDate !== undefined) {
      const d = expectedDeliveryDate ? new Date(expectedDeliveryDate) : null;
      po.expectedDeliveryDate = d && !Number.isNaN(d.getTime()) ? d : null;
    }
    if (notes !== undefined) po.notes = String(notes).trim();

    await po.save();
    return res.json({ purchaseOrder: po });
  } catch (err) {
    return next(err);
  }
});

/**
 * Strictly Admin-only approval required before sending a PO to supplier.
 */
router.post('/purchase-orders/:id/approve', requireAdmin, async (req, res, next) => {
  try {
    const po = await PurchaseOrder.findById(req.params.id);
    if (!po) {
      return res.status(404).json({ message: 'Purchase order not found.' });
    }
    if (po.status !== 'draft') {
      return res.status(400).json({ message: `Purchase order is already '${po.status}'.` });
    }

    po.status = 'approved';
    po.approvedBy = req.user._id;
    po.approvedByName = req.user.name;
    po.approvedAt = new Date();
    await po.save();

    return res.json({ purchaseOrder: po });
  } catch (err) {
    return next(err);
  }
});

router.post('/purchase-orders/:id/send', async (req, res, next) => {
  try {
    const po = await PurchaseOrder.findById(req.params.id);
    if (!po) {
      return res.status(404).json({ message: 'Purchase order not found.' });
    }
    if (po.status === 'draft') {
      return res.status(400).json({
        message: 'Purchase order must be approved by an Admin before it can be sent to the supplier.',
      });
    }
    if (po.status !== 'approved') {
      return res.status(400).json({ message: `Cannot send PO from '${po.status}' status.` });
    }

    po.status = 'sent';
    po.sentAt = new Date();
    await po.save();

    return res.json({ purchaseOrder: po });
  } catch (err) {
    return next(err);
  }
});

router.post('/purchase-orders/:id/cancel', async (req, res, next) => {
  try {
    const po = await PurchaseOrder.findById(req.params.id);
    if (!po) {
      return res.status(404).json({ message: 'Purchase order not found.' });
    }
    if (['received', 'cancelled'].includes(po.status)) {
      return res.status(400).json({ message: `Cannot cancel PO in '${po.status}' status.` });
    }
    po.status = 'cancelled';
    po.cancelledAt = new Date();
    po.cancellationReason = String(req.body?.reason || 'Cancelled by store').trim();
    await po.save();
    return res.json({ purchaseOrder: po });
  } catch (err) {
    return next(err);
  }
});

/**
 * Verify & receive purchase order items (Admin-verified ONLY, prevents duplicate receiptKey).
 * Updates inventory + Product.costPrice + creates ProductBatch if expiryDate supplied + optionally records SupplierInvoice.
 */
router.post('/purchase-orders/:id/receive', requireAdmin, async (req, res, next) => {
  try {
    const { items = [], receiptKey = '', invoiceNumber = '', invoiceDueDate = null, note = '' } = req.body || {};
    const cleanReceiptKey = String(receiptKey || '').trim();

    const po = await PurchaseOrder.findById(req.params.id);
    if (!po) {
      return res.status(404).json({ message: 'Purchase order not found.' });
    }

    // Prevent duplicate purchase receipts
    if (cleanReceiptKey) {
      const alreadyRecorded = po.receipts.some((r) => r.receiptKey === cleanReceiptKey);
      if (alreadyRecorded) {
        return res.json({ deduplicated: true, purchaseOrder: po });
      }
    }

    if (!['sent', 'partially_received', 'approved'].includes(po.status)) {
      return res.status(400).json({
        message: `Purchase order in '${po.status}' status cannot receive stock.`,
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Provide received item quantities to verify.' });
    }

    const poItemByProd = new Map(po.items.map((it) => [String(it.product), it]));
    const receiptItems = [];
    let verifiedReceiptTotal = 0;

    for (const rItem of items) {
      const qty = Number(rItem.quantity);
      if (!qty || qty === 0) continue;
      if (!Number.isInteger(qty) || qty < 1) {
        return res.status(400).json({ message: 'Received quantities must be positive whole numbers.' });
      }
      const poLine = poItemByProd.get(String(rItem.productId));
      if (!poLine) {
        return res.status(400).json({ message: 'Received product does not belong to this purchase order.' });
      }
      const remainingToReceive = poLine.orderedQuantity - poLine.receivedQuantity;
      if (qty > remainingToReceive) {
        return res.status(400).json({
          message: `Cannot receive ${qty} of ${poLine.productName}; only ${remainingToReceive} remaining on ${po.poNumber}.`,
        });
      }

      const unitPrice = roundMoney(
        rItem.purchasePrice !== undefined && rItem.purchasePrice !== ''
          ? rItem.purchasePrice
          : poLine.purchasePrice
      );

      if (rItem.expiryDate) {
        await addStockBatch({
          productId: poLine.product,
          batchNumber: rItem.batchNumber || `${po.poNumber}-${receiptItems.length + 1}`,
          manufacturingDate: rItem.manufacturingDate || null,
          expiryDate: rItem.expiryDate,
          quantity: qty,
          costPrice: unitPrice,
          supplierId: po.supplier,
          purchaseOrderId: po._id,
          action: 'purchase_receipt',
          referenceId: po.poNumber,
          note: note || `Verified PO receipt (${po.poNumber}) from ${po.supplierName}`,
          performedBy: req.user._id,
          performedByName: req.user.name,
        });
      } else {
        const updatedProd = await Product.findByIdAndUpdate(
          poLine.product,
          { $inc: { stock: qty }, $set: { costPrice: unitPrice } },
          { new: true }
        );
        if (updatedProd) {
          await InventoryLog.create({
            product: updatedProd._id,
            productName: updatedProd.name,
            sku: updatedProd.sku || '',
            action: 'purchase_receipt',
            quantityChange: qty,
            previousStock: updatedProd.stock - qty,
            newStock: updatedProd.stock,
            referenceId: po.poNumber,
            note: note || `Verified PO receipt (${po.poNumber}) from ${po.supplierName}`,
            performedBy: req.user._id,
            performedByName: req.user.name,
          });
        }
      }

      poLine.receivedQuantity += qty;
      verifiedReceiptTotal = roundMoney(verifiedReceiptTotal + qty * unitPrice);
      receiptItems.push({
        product: poLine.product,
        productName: poLine.productName,
        quantity: qty,
        purchasePrice: unitPrice,
        batchNumber: String(rItem.batchNumber || '').trim(),
        manufacturingDate: rItem.manufacturingDate ? new Date(rItem.manufacturingDate) : null,
        expiryDate: rItem.expiryDate ? new Date(rItem.expiryDate) : null,
      });
    }

    if (receiptItems.length === 0) {
      return res.status(400).json({ message: 'At least one item must have a received quantity >= 1.' });
    }

    const receiptNumber = generateReceiptNumber();
    po.receipts.push({
      receiptNumber,
      receiptKey: cleanReceiptKey,
      receivedAt: new Date(),
      verifiedBy: req.user._id,
      verifiedByName: req.user.name,
      invoiceNumber: String(invoiceNumber || '').trim(),
      note: String(note || '').trim(),
      items: receiptItems,
    });

    const allReceived = po.items.every((it) => it.receivedQuantity >= it.orderedQuantity);
    po.status = allReceived ? 'received' : 'partially_received';
    await po.save();

    let createdInvoice = null;
    if (invoiceNumber && String(invoiceNumber).trim()) {
      const cleanInvNo = String(invoiceNumber).trim();
      const existingInv = await SupplierInvoice.findOne({
        supplier: po.supplier,
        invoiceNumber: cleanInvNo,
      });
      if (!existingInv) {
        createdInvoice = await SupplierInvoice.create({
          invoiceNumber: cleanInvNo,
          supplier: po.supplier,
          supplierName: po.supplierName,
          purchaseOrder: po._id,
          poNumber: po.poNumber,
          amount: verifiedReceiptTotal > 0 ? verifiedReceiptTotal : po.totalAmount,
          paidAmount: 0,
          dueDate: invoiceDueDate ? new Date(invoiceDueDate) : null,
          status: 'unpaid',
          notes: `Invoice recorded during PO receipt ${receiptNumber}`,
          createdBy: req.user._id,
        });
      }
    }

    broadcastEvent('products_updated', { action: 'purchase_receipt', poNumber: po.poNumber });
    return res.json({ purchaseOrder: po, invoice: createdInvoice });
  } catch (err) {
    return next(err);
  }
});

// ---------- Supplier Invoices & Payments ----------

router.get('/invoices', async (req, res, next) => {
  try {
    const { supplierId, status } = req.query || {};
    const filter = {};
    if (supplierId) filter.supplier = supplierId;
    if (status && status !== 'all') filter.status = status;

    const invoices = await SupplierInvoice.find(filter).sort({ createdAt: -1 }).lean();
    const enriched = invoices.map((inv) => ({
      ...inv,
      outstandingAmount: roundMoney(Math.max(0, (inv.amount || 0) - (inv.paidAmount || 0))),
    }));
    return res.json({ invoices: enriched });
  } catch (err) {
    return next(err);
  }
});

router.post('/invoices', async (req, res, next) => {
  try {
    const {
      supplierId,
      purchaseOrderId = null,
      invoiceNumber,
      amount,
      dueDate = null,
      notes = '',
    } = req.body || {};

    if (!supplierId || !invoiceNumber || !String(invoiceNumber).trim()) {
      return res.status(400).json({ message: 'Supplier and invoice number are required.' });
    }
    const cleanAmount = roundMoney(amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return res.status(400).json({ message: 'Invoice amount must be greater than 0.' });
    }

    const supplier = await Supplier.findById(supplierId);
    if (!supplier) {
      return res.status(404).json({ message: 'Supplier not found.' });
    }

    let po = null;
    if (purchaseOrderId) {
      po = await PurchaseOrder.findById(purchaseOrderId);
    }

    const inv = await SupplierInvoice.create({
      invoiceNumber: String(invoiceNumber).trim(),
      supplier: supplier._id,
      supplierName: supplier.name,
      purchaseOrder: po?._id || null,
      poNumber: po?.poNumber || '',
      amount: cleanAmount,
      paidAmount: 0,
      dueDate: dueDate ? new Date(dueDate) : null,
      status: 'unpaid',
      notes: String(notes || '').trim(),
      createdBy: req.user._id,
    });

    return res.status(201).json({ invoice: inv });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        message: 'An invoice with this invoice number already exists for this supplier.',
      });
    }
    return next(err);
  }
});

router.post('/invoices/:id/payments', async (req, res, next) => {
  try {
    const { amount, paymentMethod = 'Bank Transfer', reference = '', note = '', paymentKey = '' } =
      req.body || {};
    const cleanPaymentKey = String(paymentKey || '').trim();
    const payAmount = roundMoney(amount);

    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      return res.status(400).json({ message: 'Payment amount must be greater than ₹0.' });
    }

    const invoice = await SupplierInvoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ message: 'Supplier invoice not found.' });
    }

    // Prevent duplicate payment records
    if (cleanPaymentKey) {
      const existing = invoice.payments.some((p) => p.paymentKey === cleanPaymentKey);
      if (existing) {
        return res.json({ deduplicated: true, invoice });
      }
    }

    const remainingBalance = roundMoney(invoice.amount - invoice.paidAmount);
    if (payAmount > remainingBalance + 0.01) {
      return res.status(400).json({
        message: `Payment ₹${payAmount} exceeds outstanding invoice balance of ₹${remainingBalance}.`,
      });
    }

    invoice.payments.push({
      paymentKey: cleanPaymentKey,
      amount: payAmount,
      paymentMethod: ['Cash', 'UPI', 'Bank Transfer', 'Cheque'].includes(paymentMethod)
        ? paymentMethod
        : 'Bank Transfer',
      reference: String(reference || '').trim(),
      note: String(note || '').trim(),
      paidAt: new Date(),
      recordedBy: req.user._id,
      recordedByName: req.user.name,
    });

    invoice.paidAmount = roundMoney(
      invoice.payments.reduce((sum, p) => sum + (p.amount || 0), 0)
    );
    if (invoice.paidAmount >= invoice.amount - 0.01) {
      invoice.paidAmount = invoice.amount;
      invoice.status = 'paid';
    } else if (invoice.paidAmount > 0) {
      invoice.status = 'partial';
    }

    await invoice.save();
    return res.json({ invoice });
  } catch (err) {
    return next(err);
  }
});

export default router;


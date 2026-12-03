import express from 'express';
import { Product } from '../models/Product.js';
import { ProductBatch } from '../models/ProductBatch.js';
import { InventoryLog } from '../models/InventoryLog.js';
import { Notification } from '../models/Notification.js';
import { User } from '../models/User.js';
import { requireAuth, requireAdmin, requireStaff } from '../middleware/auth.js';
import { addStockBatch, syncProductExpiryState } from '../utils/stockService.js';
import { roundMoney } from '../utils/money.js';
import { broadcastEvent } from '../utils/sse.js';
import { emitToAdmins } from '../utils/socket.js';

const router = express.Router();

function computeDaysRemaining(expiryDate) {
  const diffMs = new Date(expiryDate).getTime() - Date.now();
  return Math.ceil(diffMs / (24 * 60 * 60 * 1000));
}

export async function checkAndNotifyNearExpiryBatches() {
  const now = new Date();
  const threshold7 = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  // Sync any newly expired batches first
  const expiredPids = await ProductBatch.distinct('product', {
    status: 'active',
    expiryDate: { $lte: now },
  });
  for (const pid of expiredPids) {
    await syncProductExpiryState(pid);
  }

  // Notify admins for unnotified batches expiring within 7 days
  const nearBatches = await ProductBatch.find({
    status: 'active',
    remainingQuantity: { $gt: 0 },
    expiryAlertNotified: false,
    expiryDate: { $gt: now, $lte: threshold7 },
  }).populate('product', 'name unit sku');

  if (nearBatches.length === 0) return { notifiedCount: 0 };

  const adminUsers = await User.find({ role: 'admin' }).select('_id');
  for (const batch of nearBatches) {
    const daysLeft = computeDaysRemaining(batch.expiryDate);
    const prodName = batch.product?.name || 'Product';
    const title = `Near Expiry Alert: ${prodName}`;
    const message = `Batch ${batch.batchNumber} (${batch.remainingQuantity} ${batch.product?.unit || 'units'}) expires in ${Math.max(1, daysLeft)} day(s).`;

    if (adminUsers.length > 0) {
      await Notification.insertMany(
        adminUsers.map((admin) => ({
          recipient: admin._id,
          recipientRole: 'admin',
          orderNumber: batch.batchNumber,
          stage: 'expiry_alert',
          title,
          message,
          url: '/admin/expiry',
        }))
      );
      emitToAdmins('expiry_alert', { batchId: batch._id, title, message });
    }
    batch.expiryAlertNotified = true;
    await batch.save();
  }

  return { notifiedCount: nearBatches.length };
}

router.use(requireAuth, requireStaff);

/**
 * GET /api/expiry/batches
 * Lists batches with FEFO ordering, days remaining, and buckets (expired, 7d, 15d, 30d).
 */
router.get('/batches', async (req, res, next) => {
  try {
    const { window = 'all', productId, search } = req.query;
    const now = new Date();

    // Sync any newly expired batches before returning
    const expiredPids = await ProductBatch.distinct('product', {
      status: 'active',
      expiryDate: { $lte: now },
    });
    for (const pid of expiredPids) {
      await syncProductExpiryState(pid);
    }

    const filter = { remainingQuantity: { $gt: 0 }, status: { $ne: 'disposed' } };
    if (productId) {
      filter.product = productId;
    }

    const batches = await ProductBatch.find(filter)
      .populate('product', 'name sku category unit price costPrice isAvailable')
      .populate('supplier', 'name companyName')
      .sort({ expiryDate: 1, createdAt: 1 })
      .lean();

    const searchLower = String(search || '').trim().toLowerCase();
    const enriched = batches
      .filter((b) => {
        if (!searchLower) return true;
        const pName = (b.product?.name || '').toLowerCase();
        const sku = (b.product?.sku || '').toLowerCase();
        return pName.includes(searchLower) || sku.includes(searchLower) || b.batchNumber.toLowerCase().includes(searchLower);
      })
      .map((b) => {
        const daysRemaining = computeDaysRemaining(b.expiryDate);
        const isExpired = new Date(b.expiryDate) <= now || b.status === 'expired';
        return {
          ...b,
          daysRemaining: isExpired ? Math.min(0, daysRemaining) : daysRemaining,
          isExpired,
        };
      });

    const summary = {
      expiredCount: enriched.filter((b) => b.isExpired).length,
      expiredUnits: enriched.filter((b) => b.isExpired).reduce((s, b) => s + b.remainingQuantity, 0),
      expiring7Count: enriched.filter((b) => !b.isExpired && b.daysRemaining <= 7).length,
      expiring15Count: enriched.filter((b) => !b.isExpired && b.daysRemaining <= 15).length,
      expiring30Count: enriched.filter((b) => !b.isExpired && b.daysRemaining <= 30).length,
      pendingDiscountApprovals: enriched.filter((b) => b.nearExpiryDiscount?.status === 'pending_approval').length,
    };

    const filteredByWindow = enriched.filter((b) => {
      if (window === 'expired') return b.isExpired;
      if (window === '7') return !b.isExpired && b.daysRemaining <= 7;
      if (window === '15') return !b.isExpired && b.daysRemaining <= 15;
      if (window === '30') return !b.isExpired && b.daysRemaining <= 30;
      return true;
    });

    return res.json({ batches: filteredByWindow, summary });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/expiry/batches
 * Add stock batch with manufacturing date, expiry date, batch number, and quantity.
 */
router.post('/batches', async (req, res, next) => {
  try {
    const {
      productId,
      batchNumber,
      manufacturingDate,
      expiryDate,
      quantity,
      costPrice,
      supplierId,
      note,
    } = req.body || {};

    const result = await addStockBatch({
      productId,
      batchNumber,
      manufacturingDate,
      expiryDate,
      quantity,
      costPrice,
      supplierId: supplierId || null,
      action: 'batch_added',
      note,
      performedBy: req.user._id,
      performedByName: req.user.name,
    });

    broadcastEvent('products_updated', { action: 'batch_added', productId });
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/expiry/batches/:id/discount
 * Proposes a near-expiry discount. NEVER auto-applies — requires explicit admin approval.
 */
router.post('/batches/:id/discount', async (req, res, next) => {
  try {
    const batch = await ProductBatch.findById(req.params.id).populate('product');
    if (!batch) {
      return res.status(404).json({ message: 'Batch not found.' });
    }
    if (batch.status === 'expired' || new Date(batch.expiryDate) <= new Date()) {
      return res.status(400).json({ message: 'Cannot offer discounts on already expired batches.' });
    }
    if (batch.remainingQuantity <= 0 || batch.status === 'disposed') {
      return res.status(400).json({ message: 'No remaining stock in this batch.' });
    }

    const sellingPrice = batch.product?.price || 0;
    let discountPercent = Number(req.body?.discountPercent);
    let discountedPrice = req.body?.discountedPrice !== undefined ? Number(req.body.discountedPrice) : null;

    if (Number.isFinite(discountPercent) && discountPercent > 0 && discountPercent <= 90) {
      discountedPrice = roundMoney(sellingPrice * (1 - discountPercent / 100));
    } else if (Number.isFinite(discountedPrice) && discountedPrice > 0 && discountedPrice < sellingPrice) {
      discountPercent = roundMoney(((sellingPrice - discountedPrice) / sellingPrice) * 100);
    } else {
      return res.status(400).json({
        message: 'Provide a valid discountPercent (1–90%) or discountedPrice lower than selling price.',
      });
    }

    batch.nearExpiryDiscount = {
      discountPercent,
      discountedPrice,
      status: 'pending_approval',
      requestedBy: req.user._id,
      requestedByName: req.user.name,
      requestedAt: new Date(),
      approvedBy: null,
      approvedByName: '',
      approvedAt: null,
      note: String(req.body?.note || '').trim(),
    };

    await batch.save();
    return res.json({
      batch,
      message: 'Near-expiry discount created and queued for Admin approval.',
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/expiry/batches/:id/approve-discount
 * Strictly Admin-only approval gate before any near-expiry discount can apply.
 */
router.post('/batches/:id/approve-discount', requireAdmin, async (req, res, next) => {
  try {
    const { decision = 'approved', note = '' } = req.body || {};
    if (!['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ message: 'Decision must be approved or rejected.' });
    }

    const batch = await ProductBatch.findById(req.params.id);
    if (!batch) {
      return res.status(404).json({ message: 'Batch not found.' });
    }
    if (batch.status === 'expired' || new Date(batch.expiryDate) <= new Date()) {
      return res.status(400).json({ message: 'Expired batches cannot be discounted or sold.' });
    }
    if (!batch.nearExpiryDiscount || batch.nearExpiryDiscount.status === 'none') {
      return res.status(400).json({ message: 'No discount proposal exists for this batch.' });
    }

    batch.nearExpiryDiscount.status = decision;
    batch.nearExpiryDiscount.approvedBy = req.user._id;
    batch.nearExpiryDiscount.approvedByName = req.user.name;
    batch.nearExpiryDiscount.approvedAt = new Date();
    if (note) {
      batch.nearExpiryDiscount.note = String(note).trim();
    }
    await batch.save();

    const updatedProduct = await syncProductExpiryState(batch.product);
    broadcastEvent('products_updated', { action: 'expiry_discount_reviewed', productId: batch.product });

    return res.json({ batch, product: updatedProduct });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/expiry/batches/:id/dispose
 * Disposes an expired or damaged batch cleanly and audits InventoryLog.
 */
router.post('/batches/:id/dispose', async (req, res, next) => {
  try {
    const batch = await ProductBatch.findById(req.params.id);
    if (!batch) {
      return res.status(404).json({ message: 'Batch not found.' });
    }
    if (batch.status === 'disposed' || batch.remainingQuantity <= 0) {
      return res.status(400).json({ message: 'Batch has already been disposed or depleted.' });
    }

    const qtyDisposed = batch.remainingQuantity;
    const wasActive = batch.status === 'active' && new Date(batch.expiryDate) > new Date();

    batch.remainingQuantity = 0;
    batch.status = 'disposed';
    await batch.save();

    const product = await Product.findById(batch.product);
    if (product) {
      const prevStock = product.stock;
      if (wasActive) {
        const deduct = Math.min(product.stock, qtyDisposed);
        product.stock = Math.max(0, product.stock - deduct);
        await product.save();
        if (deduct > 0) {
          await InventoryLog.create({
            product: product._id,
            productName: product.name,
            sku: product.sku || '',
            action: 'damage_writeoff',
            batchId: batch._id,
            batchNumber: batch.batchNumber,
            quantityChange: -deduct,
            previousStock: prevStock,
            newStock: product.stock,
            note: String(req.body?.note || `Disposed batch ${batch.batchNumber}`),
            performedBy: req.user._id,
            performedByName: req.user.name,
          });
        }
      }
      await syncProductExpiryState(product._id);
    }

    broadcastEvent('products_updated', { action: 'batch_disposed', productId: batch.product });
    return res.json({ batch });
  } catch (err) {
    return next(err);
  }
});

router.post('/check-alerts', async (_req, res, next) => {
  try {
    const result = await checkAndNotifyNearExpiryBatches();
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

export default router;


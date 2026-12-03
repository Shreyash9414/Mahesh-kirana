import { Product } from '../models/Product.js';
import { ProductBatch } from '../models/ProductBatch.js';
import { InventoryLog } from '../models/InventoryLog.js';
import { Order } from '../models/Order.js';
import { roundMoney } from './money.js';

/**
 * Synchronizes a product's expired batches, nearest expiry date, expired stock count,
 * and approved FEFO near-expiry discount without simulating or inventing stock.
 */
export async function syncProductExpiryState(productId) {
  const now = new Date();
  const product = await Product.findById(productId);
  if (!product) return null;

  // Move any expired active batches to 'expired' and deduct unsold expired units from sellable stock
  const newlyExpiredBatches = await ProductBatch.find({
    product: productId,
    status: 'active',
    expiryDate: { $lte: now },
  });

  let newlyExpiredQty = 0;
  for (const batch of newlyExpiredBatches) {
    const claimed = await ProductBatch.findOneAndUpdate(
      { _id: batch._id, status: 'active' },
      { $set: { status: batch.remainingQuantity > 0 ? 'expired' : 'depleted' } },
      { new: true }
    );
    if (claimed && claimed.remainingQuantity > 0) {
      newlyExpiredQty += claimed.remainingQuantity;
    }
  }

  if (newlyExpiredQty > 0) {
    const prevStock = product.stock;
    const deducted = Math.min(prevStock, newlyExpiredQty);
    const updatedProd = await Product.findByIdAndUpdate(
      productId,
      {
        $inc: {
          stock: -deducted,
          expiredStock: newlyExpiredQty,
        },
      },
      { new: true }
    );
    if (updatedProd && deducted > 0) {
      await InventoryLog.create({
        product: updatedProd._id,
        productName: updatedProd.name,
        sku: updatedProd.sku || '',
        action: 'expired_disposal',
        quantityChange: -deducted,
        previousStock: prevStock,
        newStock: updatedProd.stock,
        note: `Auto-blocked ${deducted} unit(s) from expired batch(es)`,
        performedByName: 'System Expiry Guard',
      });
    }
  }

  const [totalBatchCount, activeBatches, expiredBatches] = await Promise.all([
    ProductBatch.countDocuments({ product: productId }),
    ProductBatch.find({
      product: productId,
      status: 'active',
      remainingQuantity: { $gt: 0 },
      expiryDate: { $gt: now },
    })
      .sort({ expiryDate: 1, createdAt: 1 })
      .lean(),
    ProductBatch.find({
      product: productId,
      status: 'expired',
      remainingQuantity: { $gt: 0 },
    })
      .select('remainingQuantity')
      .lean(),
  ]);

  const expiredStock = expiredBatches.reduce((sum, b) => sum + (b.remainingQuantity || 0), 0);
  const firstActive = activeBatches[0] || null;
  const approvedDiscount =
    firstActive?.nearExpiryDiscount?.status === 'approved' &&
    typeof firstActive.nearExpiryDiscount.discountedPrice === 'number'
      ? {
          activeDiscountPrice: firstActive.nearExpiryDiscount.discountedPrice,
          activeDiscountPercent: firstActive.nearExpiryDiscount.discountPercent || 0,
          activeDiscountBatchId: firstActive._id,
        }
      : {
          activeDiscountPrice: null,
          activeDiscountPercent: 0,
          activeDiscountBatchId: null,
        };

  return Product.findByIdAndUpdate(
    productId,
    {
      $set: {
        hasExpiryTracking: totalBatchCount > 0,
        expiredStock,
        nearestExpiryDate: firstActive ? firstActive.expiryDate : null,
        ...approvedDiscount,
      },
    },
    { new: true }
  );
}

/**
 * Adds a new stock batch (manufacturing date, expiry date, batch number, quantity, cost price)
 * and atomically updates Product.stock + InventoryLog.
 */
export async function addStockBatch({
  productId,
  batchNumber,
  manufacturingDate = null,
  expiryDate,
  quantity,
  costPrice = 0,
  supplierId = null,
  purchaseOrderId = null,
  action = 'batch_added',
  referenceId = '',
  note = '',
  performedBy = null,
  performedByName = 'Admin',
}) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1) {
    const err = new Error('Batch quantity must be a positive whole number.');
    err.statusCode = 400;
    throw err;
  }

  const parsedExpiry = new Date(expiryDate);
  if (!expiryDate || Number.isNaN(parsedExpiry.getTime())) {
    const err = new Error('A valid expiry date is required for batch tracking.');
    err.statusCode = 400;
    throw err;
  }

  const parsedMfg = manufacturingDate ? new Date(manufacturingDate) : null;
  if (parsedMfg && (Number.isNaN(parsedMfg.getTime()) || parsedMfg > parsedExpiry)) {
    const err = new Error('Manufacturing date must be valid and earlier than the expiry date.');
    err.statusCode = 400;
    throw err;
  }

  const product = await Product.findById(productId);
  if (!product) {
    const err = new Error('Product not found.');
    err.statusCode = 404;
    throw err;
  }

  const now = new Date();
  const isAlreadyExpired = parsedExpiry <= now;
  const cleanCost = roundMoney(costPrice || product.costPrice || 0);

  const batch = await ProductBatch.create({
    product: product._id,
    batchNumber: String(batchNumber || '').trim() || `BATCH-${Date.now().toString(36).toUpperCase()}`,
    manufacturingDate: parsedMfg,
    expiryDate: parsedExpiry,
    initialQuantity: qty,
    remainingQuantity: qty,
    costPrice: cleanCost,
    supplier: supplierId || null,
    purchaseOrder: purchaseOrderId || null,
    status: isAlreadyExpired ? 'expired' : 'active',
    addedBy: performedBy || null,
    addedByName: performedByName || 'Admin',
  });

  let updatedProduct;
  if (isAlreadyExpired) {
    updatedProduct = await Product.findByIdAndUpdate(
      product._id,
      { $inc: { expiredStock: qty }, $set: { hasExpiryTracking: true } },
      { new: true }
    );
  } else {
    const setFields = { hasExpiryTracking: true };
    if (cleanCost > 0) {
      setFields.costPrice = cleanCost;
    }
    updatedProduct = await Product.findByIdAndUpdate(
      product._id,
      { $inc: { stock: qty }, $set: setFields },
      { new: true }
    );
    await InventoryLog.create({
      product: product._id,
      productName: product.name,
      sku: product.sku || '',
      action,
      batchId: batch._id,
      batchNumber: batch.batchNumber,
      quantityChange: qty,
      previousStock: updatedProduct.stock - qty,
      newStock: updatedProduct.stock,
      referenceId: referenceId || batch.batchNumber,
      note: note || `Added batch ${batch.batchNumber} (exp ${parsedExpiry.toISOString().slice(0, 10)})`,
      performedBy: performedBy || null,
      performedByName: performedByName || 'Admin',
    });
  }

  updatedProduct = await syncProductExpiryState(product._id);
  return { batch, product: updatedProduct };
}

/**
 * FEFO allocation from active non-expired batches.
 */
async function allocateFromBatchesFEFO(productId, qty) {
  const now = new Date();
  const batches = await ProductBatch.find({
    product: productId,
    status: 'active',
    remainingQuantity: { $gt: 0 },
    expiryDate: { $gt: now },
  }).sort({ expiryDate: 1, createdAt: 1 });

  let remainingNeeded = qty;
  const allocations = [];

  for (const batch of batches) {
    if (remainingNeeded <= 0) break;
    const take = Math.min(remainingNeeded, batch.remainingQuantity);
    const updatedBatch = await ProductBatch.findOneAndUpdate(
      {
        _id: batch._id,
        status: 'active',
        expiryDate: { $gt: now },
        remainingQuantity: { $gte: take },
      },
      { $inc: { remainingQuantity: -take } },
      { new: true }
    );
    if (!updatedBatch) continue;

    if (updatedBatch.remainingQuantity <= 0) {
      updatedBatch.status = 'depleted';
      await updatedBatch.save();
    }

    allocations.push({
      batchId: updatedBatch._id,
      batchNumber: updatedBatch.batchNumber,
      quantity: take,
      costPrice: updatedBatch.costPrice || 0,
    });
    remainingNeeded -= take;
  }

  return allocations;
}

/**
 * Atomically deducts stock for a batch of items (used by online orders and physical POS sales).
 * Never sells expired batches or lets stock go below zero. Uses FEFO batch allocation when batches exist.
 * Rolls back all earlier deductions if any item fails.
 */
export async function reserveBatchStock({
  requestedItems,
  action,
  referenceId,
  note,
  performedBy,
  performedByName,
  requireAvailable = true,
  reserveForOrder = action === 'online_order_reserved',
}) {
  const reserved = [];

  try {
    for (const item of requestedItems) {
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty < 1) {
        const err = new Error('Quantity must be a positive whole number.');
        err.statusCode = 400;
        throw err;
      }

      // Enforce expiry check before any deduction
      await syncProductExpiryState(item.productId);

      const query = {
        _id: item.productId,
        stock: { $gte: qty },
      };
      if (requireAvailable) {
        query.isAvailable = true;
      }

      const incFields = { stock: -qty };
      if (reserveForOrder) {
        incFields.reservedStock = qty;
      }

      const updated = await Product.findOneAndUpdate(
        query,
        { $inc: incFields },
        { new: true }
      );

      if (!updated) {
        const existing = await Product.findById(item.productId);
        if (!existing) {
          const err = new Error('One or more selected products no longer exist.');
          err.statusCode = 404;
          throw err;
        }
        if (requireAvailable && !existing.isAvailable) {
          const err = new Error(`${existing.name} is currently unavailable.`);
          err.statusCode = 400;
          throw err;
        }
        if (existing.stock === 0 && existing.expiredStock > 0) {
          const err = new Error(
            `${existing.name} has expired stock only and cannot be sold.`
          );
          err.statusCode = 400;
          throw err;
        }
        const err = new Error(
          `Only ${existing.stock} ${existing.unit} of ${existing.name} available in stock.`
        );
        err.statusCode = 400;
        throw err;
      }

      const batchAllocations = await allocateFromBatchesFEFO(updated._id, qty);
      let effectiveCostPrice = roundMoney(updated.costPrice || 0);
      if (batchAllocations.length > 0) {
        const allocatedQty = batchAllocations.reduce((s, a) => s + a.quantity, 0);
        const allocatedCost = batchAllocations.reduce((s, a) => s + a.quantity * (a.costPrice || updated.costPrice || 0), 0);
        if (allocatedQty > 0) {
          effectiveCostPrice = roundMoney(allocatedCost / allocatedQty);
        }
        await syncProductExpiryState(updated._id);
      }

      reserved.push({
        product: updated,
        quantity: qty,
        previousStock: updated.stock + qty,
        newStock: updated.stock,
        batchAllocations,
        costPrice: effectiveCostPrice,
        reserveForOrder,
      });
    }

    if (reserved.length > 0) {
      await InventoryLog.insertMany(
        reserved.map((entry) => ({
          product: entry.product._id,
          productName: entry.product.name,
          sku: entry.product.sku || '',
          action,
          batchNumber: entry.batchAllocations.map((b) => b.batchNumber).filter(Boolean).join(', '),
          quantityChange: -entry.quantity,
          previousStock: entry.previousStock,
          newStock: entry.newStock,
          referenceId: referenceId || '',
          note: note || '',
          performedBy: performedBy || null,
          performedByName: performedByName || 'System',
        }))
      );
    }

    return reserved;
  } catch (err) {
    // Rollback previously reserved items and their FEFO batch allocations
    for (const entry of reserved) {
      const rollbackInc = { stock: entry.quantity };
      if (entry.reserveForOrder) {
        rollbackInc.reservedStock = -entry.quantity;
      }
      await Product.findByIdAndUpdate(entry.product._id, {
        $inc: rollbackInc,
      });
      for (const alloc of entry.batchAllocations || []) {
        await ProductBatch.findByIdAndUpdate(alloc.batchId, {
          $inc: { remainingQuantity: alloc.quantity },
          $set: { status: 'active' },
        });
      }
      if ((entry.batchAllocations || []).length > 0) {
        await syncProductExpiryState(entry.product._id);
      }
    }
    throw err;
  }
}

/**
 * Releases reserved stock counters once an order is dispatched / picked up (does not alter available stock).
 */
export async function releaseOrderReservedStockOnce(orderId) {
  const order = await Order.findOneAndUpdate(
    { _id: orderId, reservedReleased: false, stockRestored: false },
    { $set: { reservedReleased: true } },
    { new: true }
  );
  if (!order) return null;

  for (const item of order.items) {
    const prod = await Product.findById(item.product);
    if (prod && prod.reservedStock > 0) {
      const dec = Math.min(prod.reservedStock, item.quantity);
      if (dec > 0) {
        await Product.findByIdAndUpdate(prod._id, { $inc: { reservedStock: -dec } });
      }
    }
  }
  return order;
}

/**
 * Atomically restores stock for a cancelled or rejected order, guarded against double restoration.
 * Also restores FEFO batches when present and still unexpired.
 */
export async function restoreOrderStockOnce({ orderId, reason, performedBy, performedByName }) {
  const order = await Order.findOneAndUpdate(
    { _id: orderId, stockRestored: false },
    { $set: { stockRestored: true, reservedReleased: true } },
    { new: true }
  );

  if (!order) {
    return null;
  }

  const now = new Date();
  const logs = [];
  for (const item of order.items) {
    const currentProd = await Product.findById(item.product);
    if (!currentProd) continue;

    let restorableQty = item.quantity;
    if (Array.isArray(item.batchAllocations) && item.batchAllocations.length > 0) {
      let expiredBackCount = 0;
      for (const alloc of item.batchAllocations) {
        const batch = await ProductBatch.findById(alloc.batchId);
        if (batch) {
          if (batch.expiryDate > now) {
            batch.remainingQuantity += alloc.quantity;
            batch.status = 'active';
            await batch.save();
          } else {
            batch.remainingQuantity += alloc.quantity;
            batch.status = 'expired';
            await batch.save();
            expiredBackCount += alloc.quantity;
          }
        }
      }
      restorableQty = Math.max(0, item.quantity - expiredBackCount);
    }

    const reservedDec = Math.min(currentProd.reservedStock || 0, item.quantity);
    const updated = await Product.findByIdAndUpdate(
      item.product,
      {
        $inc: {
          stock: restorableQty,
          reservedStock: -reservedDec,
        },
      },
      { new: true }
    );

    if (updated) {
      if (Array.isArray(item.batchAllocations) && item.batchAllocations.length > 0) {
        await syncProductExpiryState(updated._id);
      }
      if (restorableQty > 0) {
        logs.push({
          product: updated._id,
          productName: updated.name,
          sku: updated.sku || '',
          action: 'online_order_restored',
          quantityChange: restorableQty,
          previousStock: updated.stock - restorableQty,
          newStock: updated.stock,
          referenceId: order.orderNumber,
          note: reason || `Order ${order.orderNumber} stock restored`,
          performedBy: performedBy || null,
          performedByName: performedByName || 'System',
        });
      }
    }
  }

  if (logs.length > 0) {
    await InventoryLog.insertMany(logs);
  }

  return order;
}

/**
 * Adjusts a single product's stock safely (preventing negative values) and logs history.
 */
export async function adjustSingleProductStock({
  productId,
  delta,
  action,
  note,
  performedBy,
  performedByName,
}) {
  const change = Number(delta);
  if (!Number.isInteger(change) || change === 0) {
    const err = new Error('Stock adjustment must be a non-zero whole number.');
    err.statusCode = 400;
    throw err;
  }

  const query = { _id: productId };
  if (change < 0) {
    query.stock = { $gte: Math.abs(change) };
  }

  const updated = await Product.findOneAndUpdate(
    query,
    { $inc: { stock: change } },
    { new: true }
  );

  if (!updated) {
    const existing = await Product.findById(productId);
    if (!existing) {
      const err = new Error('Product not found.');
      err.statusCode = 404;
      throw err;
    }
    const err = new Error(
      `Cannot reduce stock below 0. Current stock for ${existing.name} is ${existing.stock}.`
    );
    err.statusCode = 400;
    throw err;
  }

  await InventoryLog.create({
    product: updated._id,
    productName: updated.name,
    sku: updated.sku || '',
    action: action || (change > 0 ? 'restock' : 'manual_adjust'),
    quantityChange: change,
    previousStock: updated.stock - change,
    newStock: updated.stock,
    note: note || '',
    performedBy: performedBy || null,
    performedByName: performedByName || 'Admin',
  });

  return updated;
}

import express from 'express';
import crypto from 'node:crypto';
import { Order, ORDER_STATUSES } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { User } from '../models/User.js';
import { requireAuth, requireStaff } from '../middleware/auth.js';
import { getOrCreateStoreSettings } from '../utils/seed.js';
import { calculateDistanceKm, isValidCoordinate, roundDistanceKm } from '../utils/distance.js';
import { getRoadRouteBetweenPoints } from '../utils/mapService.js';
import { normalizeIndianPhone } from '../utils/phone.js';
import {
  reserveBatchStock,
  restoreOrderStockOnce,
  releaseOrderReservedStockOnce,
  syncProductExpiryState,
} from '../utils/stockService.js';
import { roundMoney } from '../utils/money.js';
import { broadcastEvent } from '../utils/sse.js';
import { notifyAdminsNewOrder, notifyCustomerOrderStage } from '../utils/notificationService.js';
import { emitToAdmins } from '../utils/socket.js';
import { sendWhatsAppCloudMessage } from '../utils/whatsappService.js';

const router = express.Router();

function generateOrderNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `MK-${datePart}-${randPart}`;
}

function generatePickupCode() {
  return `PK-${crypto.randomInt(1000, 9999)}`;
}

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const {
      customerName,
      customerPhone,
      fulfillmentType = 'delivery',
      deliveryAddress = {},
      customerLocation = {},
      items = [],
      paymentMethod = 'COD',
      notes = '',
      orderSource = 'web',
      whatsappSubmissionHash = '',
      whatsappMessageSnapshot = '',
      pickupSlot = '',
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Your cart is empty.' });
    }

    if (!['delivery', 'pickup'].includes(fulfillmentType)) {
      return res.status(400).json({ message: 'Invalid fulfillment type.' });
    }

    if (!['COD', 'UPI'].includes(paymentMethod)) {
      return res.status(400).json({ message: 'Unsupported payment method.' });
    }

    const cleanName = String(customerName || req.user.name || '').trim();
    if (cleanName.length < 2) {
      return res.status(400).json({ message: 'Please enter a valid customer name.' });
    }

    const cleanPhone = normalizeIndianPhone(customerPhone || req.user.phone);
    if (!cleanPhone) {
      return res.status(400).json({ message: 'Please enter a valid 10-digit Indian mobile number.' });
    }

    const settings = await getOrCreateStoreSettings();
    if (!settings.acceptingOrders) {
      return res.status(400).json({
        message: 'Mahesh Kirana and General Store is currently not accepting online orders. Please call the shop.',
      });
    }

    // Prevent duplicate WhatsApp or double-click submissions within 15 minutes
    if (whatsappSubmissionHash) {
      const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
      const duplicate = await Order.findOne({
        customer: req.user._id,
        whatsappSubmissionHash: String(whatsappSubmissionHash),
        createdAt: { $gte: fifteenMinsAgo },
      });
      if (duplicate) {
        return res.status(200).json({ order: duplicate, deduplicated: true });
      }
    }

    if (fulfillmentType === 'pickup') {
      if (settings.pickupEnabled === false) {
        return res.status(400).json({ message: 'Store pickup is currently disabled.' });
      }
      if (pickupSlot) {
        const nowHour = new Date().getHours();
        const matchingSlot = (settings.pickupSlots || []).find((s) => s.label === pickupSlot);
        if (!matchingSlot || !matchingSlot.enabled || nowHour >= matchingSlot.endHour) {
          return res.status(400).json({
            message: 'The selected pickup slot is unavailable. Please choose an available time slot.',
          });
        }
      }
    }

    if (paymentMethod === 'UPI' && !settings.onlinePaymentEnabled) {
      return res.status(400).json({
        message: 'Online UPI payment is currently disabled. Please choose Cash on Delivery.',
      });
    }

    let distanceKm = null;
    let cleanLat = null;
    let cleanLng = null;

    if (fulfillmentType === 'delivery') {
      if (!settings.isLocationConfigured()) {
        return res.status(400).json({
          code: 'SHOP_LOCATION_UNCONFIGURED',
          message:
            'Store delivery location has not been configured yet. Please select Collect in Person or contact the store.',
        });
      }

      cleanLat = Number(customerLocation.latitude);
      cleanLng = Number(customerLocation.longitude);
      if (!isValidCoordinate(cleanLat, cleanLng)) {
        return res.status(400).json({
          message: 'Please share your GPS location or pin your delivery location on the map.',
        });
      }

      if (!deliveryAddress.fullAddress || String(deliveryAddress.fullAddress).trim().length < 5) {
        return res.status(400).json({
          message: 'Please enter your complete delivery address (house/flat, street, area).',
        });
      }

      const rawDistance = calculateDistanceKm(
        settings.shopLocation.latitude,
        settings.shopLocation.longitude,
        cleanLat,
        cleanLng
      );
      distanceKm = roundDistanceKm(rawDistance);

      if (rawDistance > settings.deliveryRadiusKm) {
        return res.status(403).json({
          code: 'OUTSIDE_DELIVERY_RADIUS',
          distanceKm,
          allowedRadiusKm: settings.deliveryRadiusKm,
          message: `Sorry, Mahesh Kirana and General Store currently delivers only within ${settings.deliveryRadiusKm} km of our shop. You are ${distanceKm} km away — you can choose "Collect in Person" or contact the shop.`,
        });
      }
    }

    // Consolidate duplicate product IDs in cart payload
    const consolidatedMap = new Map();
    for (const raw of items) {
      const productId = String(raw.productId || '');
      const quantity = Number(raw.quantity);
      if (!productId || !Number.isInteger(quantity) || quantity < 1) {
        return res.status(400).json({ message: 'Invalid cart item or quantity.' });
      }
      consolidatedMap.set(productId, (consolidatedMap.get(productId) || 0) + quantity);
    }

    const requestedItems = Array.from(consolidatedMap.entries()).map(([productId, quantity]) => ({
      productId,
      quantity,
    }));

    // Sync expiry state and verify products exist & check minimum order value before reserving stock
    for (const reqItem of requestedItems) {
      await syncProductExpiryState(reqItem.productId);
    }
    const dbProducts = await Product.find({
      _id: { $in: requestedItems.map((i) => i.productId) },
    });
    const productById = new Map(dbProducts.map((p) => [p._id.toString(), p]));

    let previewSubtotal = 0;
    for (const reqItem of requestedItems) {
      const p = productById.get(reqItem.productId);
      if (!p) {
        return res.status(404).json({ message: 'One of the products in your cart no longer exists.' });
      }
      if (!p.isAvailable) {
        return res.status(400).json({ message: `${p.name} is currently unavailable.` });
      }
      if (p.stock === 0 && p.expiredStock > 0) {
        return res.status(400).json({ message: `${p.name} has expired stock only and cannot be ordered.` });
      }
      if (p.stock < reqItem.quantity) {
        return res.status(400).json({
          message: `Only ${p.stock} ${p.unit} of ${p.name} available in stock.`,
        });
      }
      const effectivePrice =
        p.activeDiscountPrice !== null && p.activeDiscountPrice < p.price
          ? p.activeDiscountPrice
          : p.price;
      previewSubtotal = roundMoney(previewSubtotal + effectivePrice * reqItem.quantity);
    }

    if (fulfillmentType === 'delivery' && previewSubtotal < settings.minOrderValue) {
      return res.status(400).json({
        message: `Minimum order value for home delivery is ₹${settings.minOrderValue}. Your current subtotal is ₹${previewSubtotal}.`,
      });
    }

    const orderNumber = generateOrderNumber();

    // Atomically reserve stock (prevents race conditions, negative stock, and expired batches)
    const reserved = await reserveBatchStock({
      requestedItems,
      action: 'online_order_reserved',
      referenceId: orderNumber,
      note: `Reserved for online ${fulfillmentType} order ${orderNumber}`,
      performedBy: req.user._id,
      performedByName: cleanName,
      requireAvailable: true,
    });

    const orderItems = reserved.map(({ product, quantity, costPrice, batchAllocations }) => {
      const effectivePrice =
        product.activeDiscountPrice !== null && product.activeDiscountPrice < product.price
          ? product.activeDiscountPrice
          : product.price;
      return {
        product: product._id,
        name: product.name,
        unit: product.unit,
        price: roundMoney(effectivePrice),
        costPrice: roundMoney(costPrice || product.costPrice || 0),
        discountApplied: roundMoney(Math.max(0, product.price - effectivePrice)),
        imageUrl: product.imageUrl || '',
        quantity,
        lineTotal: roundMoney(effectivePrice * quantity),
        batchAllocations: batchAllocations || [],
      };
    });

    const subtotal = roundMoney(orderItems.reduce((sum, item) => sum + item.lineTotal, 0));
    let deliveryFee = 0;
    if (fulfillmentType === 'delivery') {
      if (settings.freeDeliveryAbove > 0 && subtotal >= settings.freeDeliveryAbove) {
        deliveryFee = 0;
      } else {
        deliveryFee = settings.deliveryFee;
      }
    }
    const totalAmount = subtotal + deliveryFee;

    const pickupCode = fulfillmentType === 'pickup' ? generatePickupCode() : '';

    let order;
    try {
      order = await Order.create({
        orderNumber,
        customer: req.user._id,
        customerName: cleanName,
        customerPhone: cleanPhone,
        fulfillmentType,
        orderSource: ['web', 'whatsapp', 'mobile'].includes(orderSource) ? orderSource : 'web',
        whatsappSubmissionHash: String(whatsappSubmissionHash || ''),
        whatsappMessageSnapshot: String(whatsappMessageSnapshot || ''),
        pickupSlot: fulfillmentType === 'pickup' ? String(pickupSlot || '') : '',
        pickupCode,
        estimatedPrepTime:
          fulfillmentType === 'pickup' ? settings.pickupPrepTime || '15–20 minutes' : '',
        deliveryAddress: {
          fullAddress: String(deliveryAddress.fullAddress || '').trim(),
          landmark: String(deliveryAddress.landmark || '').trim(),
          pincode: String(deliveryAddress.pincode || '').trim(),
        },
        customerLocation: {
          latitude: cleanLat,
          longitude: cleanLng,
        },
        distanceKm,
        estimatedDeliveryTime:
          fulfillmentType === 'delivery' && settings.acceptingOrders
            ? settings.estimatedDeliveryTime || '20–30 minutes'
            : '',
        items: orderItems,
        subtotal,
        deliveryFee,
        totalAmount,
        paymentMethod,
        paymentStatus: 'pending',
        status: 'placed',
        notes: String(notes || '').trim(),
        statusHistory: [
          {
            status: 'placed',
            note:
              fulfillmentType === 'pickup'
                ? 'Order placed for in-store pickup'
                : 'Order placed for home delivery',
            changedAt: new Date(),
          },
        ],
      });
    } catch (createErr) {
      // If Order.create fails unexpectedly after reserving stock, restore stock and reservedStock immediately
      for (const entry of reserved) {
        const inc = { stock: entry.quantity };
        if (entry.reserveForOrder) inc.reservedStock = -entry.quantity;
        await Product.findByIdAndUpdate(entry.product._id, { $inc: inc });
      }
      throw createErr;
    }

    // Save customer's latest address & coordinates for convenience
    if (fulfillmentType === 'delivery') {
      req.user.savedAddress = order.deliveryAddress;
      req.user.savedLocation = order.customerLocation;
      await req.user.save();
    }

    broadcastEvent('products_updated', { action: 'order_reserved', orderNumber });
    broadcastEvent('orders_updated', { action: 'placed', orderId: order._id });

    await Promise.all([
      notifyCustomerOrderStage(order),
      notifyAdminsNewOrder(order),
      order.orderSource === 'whatsapp'
        ? sendWhatsAppCloudMessage({
            toPhone: order.customerPhone,
            bodyText: `Mahesh Kirana and General Store: Order ${order.orderNumber} (₹${order.totalAmount}) received!`,
          })
        : Promise.resolve(),
    ]);

    return res.status(201).json({ order });
  } catch (err) {
    return next(err);
  }
});

router.get('/my', requireAuth, async (req, res, next) => {
  try {
    const orders = await Order.find({ customer: req.user._id }).sort({ createdAt: -1 });
    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
});

router.get('/', requireAuth, requireStaff, async (req, res, next) => {
  try {
    const { status, search, orderSource, fulfillmentType } = req.query;
    const filter = {};
    if (status && status !== 'all') {
      filter.status = status;
    }
    if (orderSource && orderSource !== 'all') {
      filter.orderSource = orderSource;
    }
    if (fulfillmentType && fulfillmentType !== 'all') {
      filter.fulfillmentType = fulfillmentType;
    }
    if (search && String(search).trim()) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { orderNumber: regex },
        { customerName: regex },
        { customerPhone: regex },
        { pickupCode: regex },
      ];
    }

    const orders = await Order.find(filter).sort({ createdAt: -1 });
    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
});

router.post('/whatsapp-admin', requireAuth, requireStaff, async (req, res, next) => {
  try {
    const {
      customerName,
      customerPhone,
      fulfillmentType = 'delivery',
      deliveryAddress = {},
      items = [],
      notes = '',
      whatsappSubmissionHash = '',
      pickupSlot = '',
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Please add at least one product.' });
    }
    const cleanName = String(customerName || '').trim();
    const cleanPhone = normalizeIndianPhone(customerPhone);
    if (cleanName.length < 2 || !cleanPhone) {
      return res.status(400).json({ message: 'Valid customer name and 10-digit Indian mobile number are required.' });
    }

    if (whatsappSubmissionHash) {
      const existingDup = await Order.findOne({
        whatsappSubmissionHash: String(whatsappSubmissionHash),
      });
      if (existingDup) {
        return res.status(200).json({ order: existingDup, deduplicated: true });
      }
    }

    const settings = await getOrCreateStoreSettings();
    const existingCustomer = await User.findOne({ phone: cleanPhone });
    const orderNumber = generateOrderNumber();

    const requestedItems = items.map((i) => ({
      productId: i.productId,
      quantity: Number(i.quantity),
    }));

    const reserved = await reserveBatchStock({
      requestedItems,
      action: 'online_order_reserved',
      referenceId: orderNumber,
      note: `WhatsApp order ${orderNumber} recorded by admin`,
      performedBy: req.user._id,
      performedByName: req.user.name,
      requireAvailable: false,
    });

    const orderItems = reserved.map(({ product, quantity, costPrice, batchAllocations }) => ({
      product: product._id,
      name: product.name,
      unit: product.unit,
      price: roundMoney(product.price),
      costPrice: roundMoney(costPrice || product.costPrice || 0),
      imageUrl: product.imageUrl || '',
      quantity,
      lineTotal: roundMoney(product.price * quantity),
      batchAllocations: batchAllocations || [],
    }));

    const subtotal = orderItems.reduce((sum, i) => sum + i.lineTotal, 0);
    const deliveryFee =
      fulfillmentType === 'pickup'
        ? 0
        : settings.freeDeliveryAbove > 0 && subtotal >= settings.freeDeliveryAbove
        ? 0
        : settings.deliveryFee;

    const order = await Order.create({
      orderNumber,
      customer: existingCustomer?._id || req.user._id,
      customerName: cleanName,
      customerPhone: cleanPhone,
      fulfillmentType: fulfillmentType === 'pickup' ? 'pickup' : 'delivery',
      orderSource: 'whatsapp',
      whatsappSubmissionHash: String(whatsappSubmissionHash || ''),
      pickupSlot: fulfillmentType === 'pickup' ? String(pickupSlot || '') : '',
      pickupCode: fulfillmentType === 'pickup' ? generatePickupCode() : '',
      estimatedPrepTime:
        fulfillmentType === 'pickup' ? settings.pickupPrepTime || '15–20 minutes' : '',
      deliveryAddress: {
        fullAddress: String(deliveryAddress.fullAddress || '').trim(),
        landmark: String(deliveryAddress.landmark || '').trim(),
        pincode: String(deliveryAddress.pincode || '').trim(),
      },
      items: orderItems,
      subtotal,
      deliveryFee,
      totalAmount: subtotal + deliveryFee,
      paymentMethod: 'COD',
      status: 'accepted',
      notes: String(notes || '').trim(),
      statusHistory: [
        {
          status: 'accepted',
          note: 'WhatsApp order recorded and accepted by shop',
          changedAt: new Date(),
        },
      ],
    });

    broadcastEvent('products_updated', { action: 'whatsapp_order', orderNumber });
    broadcastEvent('orders_updated', { action: 'placed', orderId: order._id });
    if (existingCustomer) {
      await notifyCustomerOrderStage(order);
    }

    return res.status(201).json({ order });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/verify-pickup', requireAuth, requireStaff, async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }
    if (order.fulfillmentType !== 'pickup') {
      return res.status(400).json({ message: 'This order is not a store pickup order.' });
    }
    const providedCode = String(req.body?.pickupCode || '').trim().toUpperCase();
    if (!providedCode || providedCode !== String(order.pickupCode || '').toUpperCase()) {
      return res.status(400).json({
        message: 'Invalid pickup verification code. Please check the customer pickup code or QR.',
      });
    }

    order.status = 'delivered';
    order.paymentStatus = 'paid';
    order.pickupVerifiedAt = new Date();
    order.statusHistory.push({
      status: 'delivered',
      note: `Pickup verified (${order.pickupCode}) and collected at counter`,
      changedAt: new Date(),
    });
    await order.save();
    await releaseOrderReservedStockOnce(order._id);

    broadcastEvent('orders_updated', { action: 'pickup_collected', orderId: order._id });
    emitToAdmins('order_status_updated', { order });
    await notifyCustomerOrderStage(order, 'Collected at store counter');

    return res.json({ order });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/route', requireAuth, async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }
    const isStaff = ['admin', 'operator'].includes(req.user.role);
    const isAssignedDelivery =
      req.user.role === 'delivery' &&
      order.deliveryAssignment?.deliveryPersonUser?.toString() === req.user._id.toString();
    if (!isStaff && !isAssignedDelivery) {
      return res.status(403).json({ message: 'Access denied.' });
    }
    const settings = await getOrCreateStoreSettings();
    if (!settings.isLocationConfigured()) {
      return res.status(400).json({
        message: 'Store coordinates are not configured yet in Location & Settings.',
      });
    }
    const custLat = order.customerLocation?.latitude;
    const custLng = order.customerLocation?.longitude;
    if (!isValidCoordinate(custLat, custLng)) {
      return res.status(400).json({
        message: 'Customer GPS coordinates are not saved for this order.',
      });
    }

    const route = await getRoadRouteBetweenPoints({
      originLat: settings.shopLocation.latitude,
      originLng: settings.shopLocation.longitude,
      destLat: custLat,
      destLng: custLng,
    });

    return res.json({ route });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }
    const isStaff = ['admin', 'operator'].includes(req.user.role);
    const isAssignedDelivery =
      req.user.role === 'delivery' &&
      order.deliveryAssignment?.deliveryPersonUser?.toString() === req.user._id.toString();
    if (!isStaff && !isAssignedDelivery && order.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied.' });
    }
    return res.json({ order });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    const isAdmin = ['admin', 'operator'].includes(req.user.role);
    const isOwner = order.customer.toString() === req.user._id.toString();
    if (!isAdmin && !isOwner) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (['cancelled', 'rejected'].includes(order.status)) {
      return res.status(400).json({ message: `Order is already ${order.status}.` });
    }

    if (order.status === 'delivered') {
      return res.status(400).json({ message: 'Delivered orders cannot be cancelled.' });
    }

    if (!isAdmin && !['placed', 'accepted'].includes(order.status)) {
      return res.status(400).json({
        message: 'Order is already being prepared or out for delivery. Please call the store to cancel.',
      });
    }

    const reason = String(req.body.reason || (isAdmin ? 'Cancelled by store' : 'Cancelled by customer')).trim();

    order.status = 'cancelled';
    order.cancellationReason = reason;
    order.statusHistory.push({
      status: 'cancelled',
      note: reason,
      changedAt: new Date(),
    });
    await order.save();

    await restoreOrderStockOnce({
      orderId: order._id,
      reason,
      performedBy: req.user._id,
      performedByName: req.user.name,
    });

    const refreshed = await Order.findById(order._id);
    broadcastEvent('products_updated', { action: 'order_cancelled', orderNumber: order.orderNumber });
    broadcastEvent('orders_updated', { action: 'cancelled', orderId: order._id });
    emitToAdmins('order_status_updated', { order: refreshed });
    await notifyCustomerOrderStage(refreshed, reason);
    return res.json({ order: refreshed });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/status', requireAuth, requireStaff, async (req, res, next) => {
  try {
    const { status, note, paymentStatus } = req.body;
    if (!ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Invalid order status.' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    if (['cancelled', 'rejected'].includes(order.status) && !['cancelled', 'rejected'].includes(status)) {
      return res.status(400).json({
        message: `Cannot change status of a ${order.status} order.`,
      });
    }

    order.status = status;
    if (paymentStatus && ['pending', 'paid'].includes(paymentStatus)) {
      order.paymentStatus = paymentStatus;
    } else if (status === 'delivered') {
      order.paymentStatus = 'paid';
    }

    const statusNote = String(note || '').trim();
    if (['rejected', 'cancelled'].includes(status)) {
      order.cancellationReason = statusNote || `Order ${status} by store`;
    }

    order.statusHistory.push({
      status,
      note: statusNote || `Status updated to ${status.replace(/_/g, ' ')}`,
      changedAt: new Date(),
    });

    await order.save();

    if (['rejected', 'cancelled'].includes(status)) {
      await restoreOrderStockOnce({
        orderId: order._id,
        reason: order.cancellationReason,
        performedBy: req.user._id,
        performedByName: req.user.name,
      });
      broadcastEvent('products_updated', { action: `order_${status}`, orderNumber: order.orderNumber });
    } else if (['out_for_delivery', 'delivered'].includes(status)) {
      await releaseOrderReservedStockOnce(order._id);
    }

    const refreshed = await Order.findById(order._id);
    broadcastEvent('orders_updated', { action: 'status_updated', orderId: order._id, status });
    emitToAdmins('order_status_updated', { order: refreshed });
    await notifyCustomerOrderStage(refreshed, statusNote);
    return res.json({ order: refreshed });
  } catch (err) {
    return next(err);
  }
});

export default router;


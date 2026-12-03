import express from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { DeliveryPerson } from '../models/DeliveryPerson.js';
import { Order } from '../models/Order.js';
import { User } from '../models/User.js';
import { Notification } from '../models/Notification.js';
import { requireAuth, requireAdmin, requireStaff, requireDeliveryRole } from '../middleware/auth.js';
import { normalizeIndianPhone } from '../utils/phone.js';
import { calculateDistanceKm, isValidCoordinate, roundDistanceKm } from '../utils/distance.js';
import { getOrCreateStoreSettings } from '../utils/seed.js';
import { getRoadRouteBetweenPoints } from '../utils/mapService.js';
import { releaseOrderReservedStockOnce } from '../utils/stockService.js';
import { broadcastEvent } from '../utils/sse.js';
import { emitToAdmins, emitToUser } from '../utils/socket.js';
import { notifyCustomerOrderStage } from '../utils/notificationService.js';

const router = express.Router();

function estimateTravelMinutes(distanceKm, activeOrderCount) {
  const travelMins = Math.max(4, Math.round((distanceKm || 1.2) * 4));
  const queuePenaltyMins = (activeOrderCount || 0) * 6;
  return travelMins + queuePenaltyMins;
}

async function resolveDriverSuggestions(order) {
  const settings = await getOrCreateStoreSettings();
  const personnel = await DeliveryPerson.find().sort({ name: 1 }).lean();

  const custLat = order.customerLocation?.latitude;
  const custLng = order.customerLocation?.longitude;
  const hasCustCoords = isValidCoordinate(custLat, custLng);

  const shopLat = settings.shopLocation?.latitude;
  const shopLng = settings.shopLocation?.longitude;
  const hasShopCoords = isValidCoordinate(shopLat, shopLng);

  const ranked = personnel.map((dp) => {
    const activeCount = Array.isArray(dp.activeOrderIds) ? dp.activeOrderIds.length : 0;
    const capacityRemaining = Math.max(0, (dp.maxActiveOrders || 3) - activeCount);
    const eligible =
      dp.isAvailable === true &&
      dp.availabilityStatus !== 'offline' &&
      capacityRemaining > 0;

    // Only use driver live GPS if driver explicitly enabled location sharing
    const hasDriverGps =
      dp.locationSharingEnabled === true &&
      isValidCoordinate(dp.currentLocation?.latitude, dp.currentLocation?.longitude);

    const refLat = hasDriverGps ? dp.currentLocation.latitude : shopLat;
    const refLng = hasDriverGps ? dp.currentLocation.longitude : shopLng;

    let distanceKm = null;
    if (hasCustCoords && isValidCoordinate(refLat, refLng)) {
      distanceKm = roundDistanceKm(calculateDistanceKm(refLat, refLng, custLat, custLng));
    } else if (hasCustCoords && hasShopCoords) {
      distanceKm = roundDistanceKm(calculateDistanceKm(shopLat, shopLng, custLat, custLng));
    }

    const estimatedMinutes = estimateTravelMinutes(distanceKm, activeCount);
    const score = (eligible ? 0 : 10000) + (distanceKm ?? 5) * 10 + activeCount * 15;

    return {
      _id: dp._id,
      user: dp.user,
      name: dp.name,
      phone: dp.phone,
      vehicleType: dp.vehicleType,
      vehicleNumber: dp.vehicleNumber,
      isAvailable: dp.isAvailable,
      availabilityStatus: dp.availabilityStatus,
      activeOrderCount: activeCount,
      maxActiveOrders: dp.maxActiveOrders || 3,
      capacityRemaining,
      eligible,
      locationSharingEnabled: dp.locationSharingEnabled,
      distanceKm,
      estimatedMinutes,
      score,
    };
  });

  ranked.sort((a, b) => a.score - b.score);
  const firstEligible = ranked.find((r) => r.eligible);
  return ranked.map((r) => ({
    ...r,
    recommended: Boolean(firstEligible && String(r._id) === String(firstEligible._id)),
  }));
}

async function notifyDeliveryPersonAssigned(deliveryPerson, order, messageTitle, messageBody) {
  if (!deliveryPerson?.user) return;
  const notif = await Notification.create({
    recipient: deliveryPerson.user,
    recipientRole: 'delivery',
    order: order._id,
    orderNumber: order.orderNumber,
    stage: 'delivery_assigned',
    title: messageTitle,
    message: messageBody,
    url: '/delivery',
  });
  emitToUser(deliveryPerson.user, 'delivery_assigned', {
    orderId: order._id,
    orderNumber: order.orderNumber,
    notification: notif,
  });
}

// ---------- Admin / Staff Delivery Management Endpoints ----------

router.get('/personnel', requireAuth, requireStaff, async (_req, res, next) => {
  try {
    const personnel = await DeliveryPerson.find()
      .populate({
        path: 'activeOrderIds',
        select: 'orderNumber customerName status totalAmount deliveryAssignment distanceKm createdAt',
      })
      .sort({ isAvailable: -1, name: 1 })
      .lean();

    // Respect driver location sharing opt-in even in API response
    const sanitized = personnel.map((dp) => ({
      ...dp,
      currentLocation: dp.locationSharingEnabled
        ? dp.currentLocation
        : { latitude: null, longitude: null, updatedAt: null },
      activeOrderCount: Array.isArray(dp.activeOrderIds) ? dp.activeOrderIds.length : 0,
    }));

    return res.json({ personnel: sanitized });
  } catch (err) {
    return next(err);
  }
});

router.post('/personnel', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const {
      name,
      phone,
      vehicleType = 'Bike',
      vehicleNumber = '',
      maxActiveOrders = 3,
      password = '',
      isAvailable = true,
    } = req.body || {};

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ message: 'Delivery person name is required.' });
    }
    const cleanPhone = normalizeIndianPhone(phone);
    if (!cleanPhone) {
      return res.status(400).json({ message: 'Valid 10-digit Indian mobile number is required.' });
    }

    const existingDp = await DeliveryPerson.findOne({ phone: cleanPhone });
    if (existingDp) {
      return res.status(409).json({ message: 'A delivery person with this phone already exists.' });
    }

    let linkedUser = await User.findOne({ phone: cleanPhone });
    if (!linkedUser && password) {
      if (String(password).length < 6) {
        return res.status(400).json({ message: 'Login password must be at least 6 characters.' });
      }
      const passwordHash = await bcrypt.hash(String(password), 10);
      linkedUser = await User.create({
        name: String(name).trim(),
        phone: cleanPhone,
        passwordHash,
        role: 'delivery',
        smsUnsubscribeToken: crypto.randomBytes(12).toString('hex'),
      });
    } else if (linkedUser && linkedUser.role === 'delivery') {
      // link existing delivery account
    }

    const person = await DeliveryPerson.create({
      user: linkedUser?._id || null,
      name: String(name).trim(),
      phone: cleanPhone,
      vehicleType,
      vehicleNumber: String(vehicleNumber || '').trim(),
      isAvailable: Boolean(isAvailable),
      availabilityStatus: Boolean(isAvailable) ? 'available' : 'offline',
      maxActiveOrders: Math.max(1, Math.min(20, Number(maxActiveOrders) || 3)),
      locationSharingEnabled: false,
    });

    return res.status(201).json({ person });
  } catch (err) {
    return next(err);
  }
});

router.patch('/personnel/:id', requireAuth, requireStaff, async (req, res, next) => {
  try {
    const person = await DeliveryPerson.findById(req.params.id);
    if (!person) {
      return res.status(404).json({ message: 'Delivery person not found.' });
    }
    const { name, vehicleType, vehicleNumber, isAvailable, availabilityStatus, maxActiveOrders } =
      req.body || {};

    if (name && String(name).trim().length >= 2) person.name = String(name).trim();
    if (['Bike', 'Scooter', 'Cycle', 'Van'].includes(vehicleType)) person.vehicleType = vehicleType;
    if (vehicleNumber !== undefined) person.vehicleNumber = String(vehicleNumber).trim();
    if (typeof isAvailable === 'boolean') {
      person.isAvailable = isAvailable;
      if (!isAvailable) {
        person.availabilityStatus = 'offline';
      } else if (person.availabilityStatus === 'offline') {
        person.availabilityStatus = person.activeOrderIds.length >= person.maxActiveOrders ? 'busy' : 'available';
      }
    }
    if (['available', 'busy', 'offline'].includes(availabilityStatus)) {
      person.availabilityStatus = availabilityStatus;
      person.isAvailable = availabilityStatus !== 'offline';
    }
    if (maxActiveOrders !== undefined) {
      person.maxActiveOrders = Math.max(1, Math.min(20, Number(maxActiveOrders) || 3));
    }

    await person.save();
    broadcastEvent('delivery_updated', { action: 'personnel_updated', id: person._id });
    return res.json({ person });
  } catch (err) {
    return next(err);
  }
});

router.get('/suggestions/:orderId', requireAuth, requireStaff, async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }
    if (order.fulfillmentType !== 'delivery') {
      return res.status(400).json({ message: 'Store pickup orders do not require a delivery rider.' });
    }
    const suggestions = await resolveDriverSuggestions(order);
    return res.json({ suggestions });
  } catch (err) {
    return next(err);
  }
});

router.post('/assign/:orderId', requireAuth, requireStaff, async (req, res, next) => {
  try {
    const { deliveryPersonId } = req.body || {};
    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }
    if (order.fulfillmentType !== 'delivery') {
      return res.status(400).json({ message: 'Cannot assign delivery rider to a pickup order.' });
    }
    if (['delivered', 'cancelled', 'rejected'].includes(order.status)) {
      return res.status(400).json({ message: `Cannot assign rider to a ${order.status} order.` });
    }

    const suggestions = await resolveDriverSuggestions(order);
    let chosenId = deliveryPersonId;
    if (!chosenId) {
      const top = suggestions.find((s) => s.eligible);
      if (!top) {
        return res.status(400).json({ message: 'No available delivery personnel with remaining capacity.' });
      }
      chosenId = top._id;
    }

    const person = await DeliveryPerson.findById(chosenId);
    if (!person) {
      return res.status(404).json({ message: 'Delivery person not found.' });
    }
    if (!person.isAvailable || person.availabilityStatus === 'offline') {
      return res.status(400).json({
        message: `${person.name} is currently unavailable/offline and cannot be assigned orders.`,
      });
    }

    const alreadyAssignedHere =
      order.deliveryAssignment?.deliveryPerson &&
      String(order.deliveryAssignment.deliveryPerson) === String(person._id);

    if (!alreadyAssignedHere && person.activeOrderIds.length >= person.maxActiveOrders) {
      return res.status(400).json({
        message: `${person.name} is already at max delivery capacity (${person.maxActiveOrders} active orders).`,
      });
    }

    // Remove from previous rider's activeOrderIds if reassigning
    if (order.deliveryAssignment?.deliveryPerson && !alreadyAssignedHere) {
      await DeliveryPerson.findByIdAndUpdate(order.deliveryAssignment.deliveryPerson, {
        $pull: { activeOrderIds: order._id },
      });
    }

    const candidateMeta = suggestions.find((s) => String(s._id) === String(person._id));
    const etaMins = candidateMeta?.estimatedMinutes || 20;
    const distKm = candidateMeta?.distanceKm ?? order.distanceKm ?? null;

    order.deliveryAssignment = {
      deliveryPerson: person._id,
      deliveryPersonUser: person.user || null,
      deliveryPersonName: person.name,
      deliveryPersonPhone: person.phone,
      status: 'assigned',
      assignedAt: new Date(),
      respondedAt: null,
      pickedUpAt: null,
      outForDeliveryAt: null,
      deliveredAt: null,
      rejectionReason: '',
      estimatedMinutes: etaMins,
      distanceToCustomerKm: distKm,
    };
    order.estimatedDeliveryTime = `${etaMins} mins (Rider: ${person.name})`;
    order.statusHistory.push({
      status: order.status,
      note: `Assigned to delivery partner ${person.name} (${person.phone})`,
      changedAt: new Date(),
    });
    await order.save();

    if (!person.activeOrderIds.some((id) => String(id) === String(order._id))) {
      person.activeOrderIds.push(order._id);
    }
    if (person.activeOrderIds.length >= person.maxActiveOrders) {
      person.availabilityStatus = 'busy';
    }
    await person.save();

    await notifyDeliveryPersonAssigned(
      person,
      order,
      `New Delivery Assigned (${order.orderNumber})`,
      `Order ${order.orderNumber} assigned to you (Est. ${etaMins} mins). Open Delivery Portal to accept or reject.`
    );

    broadcastEvent('orders_updated', { action: 'delivery_assigned', orderId: order._id });
    broadcastEvent('delivery_updated', { action: 'assigned', orderId: order._id });
    emitToAdmins('order_status_updated', { order });

    return res.json({ order, deliveryPerson: person });
  } catch (err) {
    return next(err);
  }
});

// ---------- Delivery Person Self-Service Portal Endpoints ----------

async function findRiderForUser(user) {
  if (!user) return null;
  let dp = await DeliveryPerson.findOne({ user: user._id });
  if (!dp) {
    dp = await DeliveryPerson.findOne({ phone: user.phone });
  }
  return dp;
}

router.get('/my/profile', requireAuth, requireDeliveryRole, async (req, res, next) => {
  try {
    const dp = await findRiderForUser(req.user);
    if (!dp) {
      return res.status(404).json({ message: 'No delivery person profile is linked to this account.' });
    }
    return res.json({ person: dp });
  } catch (err) {
    return next(err);
  }
});

router.patch('/my/location', requireAuth, requireDeliveryRole, async (req, res, next) => {
  try {
    const dp = await findRiderForUser(req.user);
    if (!dp) {
      return res.status(404).json({ message: 'Delivery person profile not found.' });
    }

    const { locationSharingEnabled, latitude, longitude, availabilityStatus } = req.body || {};

    if (['available', 'busy', 'offline'].includes(availabilityStatus)) {
      dp.availabilityStatus = availabilityStatus;
      dp.isAvailable = availabilityStatus !== 'offline';
    }

    if (typeof locationSharingEnabled === 'boolean') {
      dp.locationSharingEnabled = locationSharingEnabled;
      if (!locationSharingEnabled) {
        dp.currentLocation = { latitude: null, longitude: null, updatedAt: null };
      }
    }

    if (latitude !== undefined && longitude !== undefined) {
      if (!dp.locationSharingEnabled) {
        return res.status(403).json({
          message: 'Location tracking is disabled. Enable live location sharing explicitly before sending coordinates.',
        });
      }
      const lat = Number(latitude);
      const lng = Number(longitude);
      if (!isValidCoordinate(lat, lng)) {
        return res.status(400).json({ message: 'Valid latitude and longitude coordinates are required.' });
      }
      dp.currentLocation = { latitude: lat, longitude: lng, updatedAt: new Date() };
    }

    await dp.save();
    broadcastEvent('delivery_updated', { action: 'rider_location', id: dp._id });
    emitToAdmins('delivery_location_updated', {
      deliveryPersonId: dp._id,
      locationSharingEnabled: dp.locationSharingEnabled,
      currentLocation: dp.locationSharingEnabled ? dp.currentLocation : null,
    });

    return res.json({ person: dp });
  } catch (err) {
    return next(err);
  }
});

router.get('/my/orders', requireAuth, requireDeliveryRole, async (req, res, next) => {
  try {
    const dp = await findRiderForUser(req.user);
    if (!dp) {
      return res.json({ orders: [] });
    }
    // Strict privacy: a delivery rider only sees orders assigned directly to them
    const orders = await Order.find({
      'deliveryAssignment.deliveryPerson': dp._id,
    }).sort({ createdAt: -1 });
    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
});

router.get('/my/orders/:orderId/route', requireAuth, requireDeliveryRole, async (req, res, next) => {
  try {
    const dp = await findRiderForUser(req.user);
    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }
    const isStaff = ['admin', 'operator'].includes(req.user.role);
    if (
      !isStaff &&
      (!dp || String(order.deliveryAssignment?.deliveryPerson) !== String(dp._id))
    ) {
      return res.status(403).json({ message: 'Access denied: order is not assigned to you.' });
    }

    const settings = await getOrCreateStoreSettings();
    const custLat = order.customerLocation?.latitude;
    const custLng = order.customerLocation?.longitude;
    if (!isValidCoordinate(custLat, custLng)) {
      return res.status(400).json({ message: 'Customer delivery GPS coordinates unavailable.' });
    }

    const useDriverOrigin =
      dp?.locationSharingEnabled &&
      isValidCoordinate(dp.currentLocation?.latitude, dp.currentLocation?.longitude);
    const originLat = useDriverOrigin ? dp.currentLocation.latitude : settings.shopLocation.latitude;
    const originLng = useDriverOrigin ? dp.currentLocation.longitude : settings.shopLocation.longitude;

    if (!isValidCoordinate(originLat, originLng)) {
      return res.status(400).json({ message: 'Origin coordinates not configured.' });
    }

    const route = await getRoadRouteBetweenPoints({
      originLat,
      originLng,
      destLat: custLat,
      destLng: custLng,
    });
    return res.json({ route });
  } catch (err) {
    return next(err);
  }
});

router.post('/orders/:orderId/respond', requireAuth, requireDeliveryRole, async (req, res, next) => {
  try {
    const { decision, reason = '' } = req.body || {};
    if (!['accepted', 'rejected'].includes(decision)) {
      return res.status(400).json({ message: 'Decision must be accepted or rejected.' });
    }

    const dp = await findRiderForUser(req.user);
    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    const isStaff = ['admin', 'operator'].includes(req.user.role);
    const assignedId = order.deliveryAssignment?.deliveryPerson;
    if (!assignedId) {
      return res.status(400).json({ message: 'No delivery rider is assigned to this order.' });
    }
    if (!isStaff && (!dp || String(assignedId) !== String(dp._id))) {
      return res.status(403).json({ message: 'Only the assigned delivery person can respond.' });
    }

    order.deliveryAssignment.status = decision;
    order.deliveryAssignment.respondedAt = new Date();
    if (decision === 'rejected') {
      order.deliveryAssignment.rejectionReason = String(reason || 'Declined by delivery partner').trim();
      await DeliveryPerson.findByIdAndUpdate(assignedId, {
        $pull: { activeOrderIds: order._id },
      });
    }

    order.statusHistory.push({
      status: order.status,
      note:
        decision === 'accepted'
          ? `Delivery partner ${order.deliveryAssignment.deliveryPersonName} accepted the delivery`
          : `Delivery partner ${order.deliveryAssignment.deliveryPersonName} rejected: ${order.deliveryAssignment.rejectionReason}`,
      changedAt: new Date(),
    });
    await order.save();

    broadcastEvent('orders_updated', { action: `delivery_${decision}`, orderId: order._id });
    broadcastEvent('delivery_updated', { action: decision, orderId: order._id });
    emitToAdmins('order_status_updated', { order });

    return res.json({ order });
  } catch (err) {
    return next(err);
  }
});

router.patch('/orders/:orderId/status', requireAuth, requireDeliveryRole, async (req, res, next) => {
  try {
    const { status, note = '' } = req.body || {};
    if (!['picked_up', 'out_for_delivery', 'delivered'].includes(status)) {
      return res.status(400).json({
        message: 'Delivery status update must be picked_up, out_for_delivery, or delivered.',
      });
    }

    const dp = await findRiderForUser(req.user);
    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    const isStaff = ['admin', 'operator'].includes(req.user.role);
    const assignedId = order.deliveryAssignment?.deliveryPerson;
    if (!isStaff && (!dp || String(assignedId) !== String(dp._id))) {
      return res.status(403).json({ message: 'Only the assigned delivery rider or admin can update delivery progress.' });
    }

    const now = new Date();
    order.deliveryAssignment.status = status;
    if (status === 'picked_up') {
      order.deliveryAssignment.pickedUpAt = now;
      if (['placed', 'accepted', 'preparing'].includes(order.status)) {
        order.status = 'ready_for_delivery';
      }
    } else if (status === 'out_for_delivery') {
      order.deliveryAssignment.outForDeliveryAt = now;
      order.status = 'out_for_delivery';
      await releaseOrderReservedStockOnce(order._id);
    } else if (status === 'delivered') {
      order.deliveryAssignment.deliveredAt = now;
      order.status = 'delivered';
      order.paymentStatus = 'paid';
      await releaseOrderReservedStockOnce(order._id);
      if (assignedId) {
        const rider = await DeliveryPerson.findByIdAndUpdate(
          assignedId,
          {
            $pull: { activeOrderIds: order._id },
            $inc: { totalDeliveriesCompleted: 1 },
          },
          { new: true }
        );
        if (rider && rider.isAvailable && rider.activeOrderIds.length < rider.maxActiveOrders) {
          rider.availabilityStatus = 'available';
          await rider.save();
        }
      }
    }

    const label = note || `Delivery status: ${status.replace(/_/g, ' ')} (${order.deliveryAssignment.deliveryPersonName || req.user.name})`;
    order.statusHistory.push({
      status: order.status,
      note: label,
      changedAt: now,
    });
    await order.save();

    broadcastEvent('orders_updated', { action: status, orderId: order._id });
    broadcastEvent('delivery_updated', { action: status, orderId: order._id });
    emitToAdmins('order_status_updated', { order });
    await notifyCustomerOrderStage(order, note);

    return res.json({ order });
  } catch (err) {
    return next(err);
  }
});

export default router;


import express from 'express';
import { getOrCreateStoreSettings } from '../utils/seed.js';
import { calculateDistanceKm, isValidCoordinate, roundDistanceKm } from '../utils/distance.js';
import { resolveAddressCoordinates } from '../utils/mapService.js';
import { normalizeIndianPhone } from '../utils/phone.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { broadcastEvent } from '../utils/sse.js';

const router = express.Router();

function formatPublicSettings(settings) {
  return {
    shopName: settings.shopName,
    shopLocation: settings.shopLocation,
    isLocationConfigured: settings.isLocationConfigured(),
    deliveryRadiusKm: settings.deliveryRadiusKm,
    estimatedDeliveryTime: settings.estimatedDeliveryTime || '20–30 minutes',
    deliveryFee: settings.deliveryFee,
    freeDeliveryAbove: settings.freeDeliveryAbove,
    minOrderValue: settings.minOrderValue,
    contactPhone: settings.contactPhone,
    whatsappNumber: settings.whatsappNumber,
    openingHours: settings.openingHours,
    acceptingOrders: settings.acceptingOrders,
    pickupEnabled: settings.pickupEnabled ?? true,
    pickupPrepTime: settings.pickupPrepTime || '15–20 minutes',
    pickupSlots: settings.pickupSlots || [],
    onlinePaymentEnabled: settings.onlinePaymentEnabled,
    upiId: settings.upiId,
  };
}

function getAvailablePickupSlots(settings) {
  const nowHour = new Date().getHours();
  return (settings.pickupSlots || []).map((slot) => ({
    label: slot.label,
    startHour: slot.startHour,
    endHour: slot.endHour,
    enabled: slot.enabled,
    available: Boolean(slot.enabled) && nowHour < slot.endHour,
  }));
}

router.get('/pickup-slots', async (_req, res, next) => {
  try {
    const settings = await getOrCreateStoreSettings();
    return res.json({
      pickupEnabled: settings.pickupEnabled ?? true,
      pickupPrepTime: settings.pickupPrepTime || '15–20 minutes',
      openingHours: settings.openingHours,
      slots: getAvailablePickupSlots(settings),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (_req, res, next) => {
  try {
    const settings = await getOrCreateStoreSettings();
    return res.json({ settings: formatPublicSettings(settings) });
  } catch (err) {
    return next(err);
  }
});

router.put('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const settings = await getOrCreateStoreSettings();
    const {
      shopName,
      shopLocation,
      deliveryRadiusKm,
      estimatedDeliveryTime,
      deliveryFee,
      freeDeliveryAbove,
      minOrderValue,
      contactPhone,
      whatsappNumber,
      openingHours,
      acceptingOrders,
      pickupEnabled,
      pickupPrepTime,
      pickupSlots,
      onlinePaymentEnabled,
      upiId,
    } = req.body;

    if (shopName !== undefined && String(shopName).trim()) {
      settings.shopName = String(shopName).trim();
    }

    if (shopLocation !== undefined) {
      const lat =
        shopLocation.latitude === '' || shopLocation.latitude === null
          ? null
          : Number(shopLocation.latitude);
      const lng =
        shopLocation.longitude === '' || shopLocation.longitude === null
          ? null
          : Number(shopLocation.longitude);

      if ((lat !== null || lng !== null) && !isValidCoordinate(lat, lng)) {
        return res.status(400).json({
          message: 'Please provide valid shop latitude (-90 to 90) and longitude (-180 to 180).',
        });
      }

      settings.shopLocation = {
        latitude: lat,
        longitude: lng,
        addressText: String(shopLocation.addressText || '').trim(),
        landmark: String(shopLocation.landmark || '').trim(),
      };
    }

    if (deliveryRadiusKm !== undefined) {
      const radius = Number(deliveryRadiusKm);
      if (radius !== 2 && radius !== 3) {
        return res.status(400).json({
          message: 'Delivery radius must be either 2 km or 3 km.',
        });
      }
      settings.deliveryRadiusKm = radius;
    }

    if (estimatedDeliveryTime !== undefined) {
      settings.estimatedDeliveryTime = String(estimatedDeliveryTime).trim();
    }

    if (deliveryFee !== undefined) {
      const fee = Number(deliveryFee);
      if (!Number.isFinite(fee) || fee < 0) {
        return res.status(400).json({ message: 'Delivery fee must be ₹0 or greater.' });
      }
      settings.deliveryFee = fee;
    }

    if (freeDeliveryAbove !== undefined) {
      const threshold = Number(freeDeliveryAbove);
      if (!Number.isFinite(threshold) || threshold < 0) {
        return res.status(400).json({ message: 'Free delivery threshold must be ₹0 or greater.' });
      }
      settings.freeDeliveryAbove = threshold;
    }

    if (minOrderValue !== undefined) {
      const minVal = Number(minOrderValue);
      if (!Number.isFinite(minVal) || minVal < 0) {
        return res.status(400).json({ message: 'Minimum order value must be ₹0 or greater.' });
      }
      settings.minOrderValue = minVal;
    }

    if (contactPhone !== undefined) {
      if (String(contactPhone).trim() === '') {
        settings.contactPhone = '';
      } else {
        const norm = normalizeIndianPhone(contactPhone);
        if (!norm) {
          return res.status(400).json({ message: 'Contact phone must be a valid 10-digit Indian mobile number.' });
        }
        settings.contactPhone = norm;
      }
    }

    if (whatsappNumber !== undefined) {
      if (String(whatsappNumber).trim() === '') {
        settings.whatsappNumber = '';
      } else {
        const norm = normalizeIndianPhone(whatsappNumber);
        if (!norm) {
          return res.status(400).json({ message: 'WhatsApp number must be a valid 10-digit Indian mobile number.' });
        }
        settings.whatsappNumber = norm;
      }
    }

    if (openingHours !== undefined) settings.openingHours = String(openingHours).trim();
    if (acceptingOrders !== undefined) settings.acceptingOrders = Boolean(acceptingOrders);
    if (pickupEnabled !== undefined) settings.pickupEnabled = Boolean(pickupEnabled);
    if (pickupPrepTime !== undefined) settings.pickupPrepTime = String(pickupPrepTime).trim();
    if (Array.isArray(pickupSlots)) {
      settings.pickupSlots = pickupSlots
        .filter((s) => s && s.label)
        .map((s) => ({
          label: String(s.label).trim(),
          startHour: Number(s.startHour) || 8,
          endHour: Number(s.endHour) || 22,
          enabled: s.enabled !== false,
        }));
    }
    if (onlinePaymentEnabled !== undefined) settings.onlinePaymentEnabled = Boolean(onlinePaymentEnabled);
    if (upiId !== undefined) settings.upiId = String(upiId).trim();

    await settings.save();
    broadcastEvent('settings_updated', { settings: formatPublicSettings(settings) });
    return res.json({ settings: formatPublicSettings(settings) });
  } catch (err) {
    return next(err);
  }
});

router.post('/check-delivery', async (req, res, next) => {
  try {
    const settings = await getOrCreateStoreSettings();
    if (!settings.isLocationConfigured()) {
      return res.json({
        locationConfigured: false,
        eligible: false,
        distanceKm: null,
        allowedRadiusKm: settings.deliveryRadiusKm,
        message:
          'Shop location is not configured yet by the store owner. You can still contact the shop or choose in-store pickup.',
      });
    }

    const lat = Number(req.body.latitude);
    const lng = Number(req.body.longitude);
    if (!isValidCoordinate(lat, lng)) {
      return res.status(400).json({
        message: 'Valid latitude and longitude coordinates are required to check delivery availability.',
      });
    }

    const rawDistance = calculateDistanceKm(
      settings.shopLocation.latitude,
      settings.shopLocation.longitude,
      lat,
      lng
    );
    const distanceKm = roundDistanceKm(rawDistance);
    const eligible = rawDistance <= settings.deliveryRadiusKm;

    return res.json({
      locationConfigured: true,
      eligible,
      distanceKm,
      allowedRadiusKm: settings.deliveryRadiusKm,
      estimatedDeliveryTime:
        eligible && settings.acceptingOrders
          ? settings.estimatedDeliveryTime || '20–30 minutes'
          : '',
      shopLocation: settings.shopLocation,
      message: eligible
        ? 'Great! Mahesh Kirana and General Store delivers to your location.'
        : `Sorry, Mahesh Kirana and General Store currently delivers only within ${settings.deliveryRadiusKm} km of our shop.`,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/geocode', async (req, res, next) => {
  try {
    const address = String(req.body?.address || '').trim();
    const geo = await resolveAddressCoordinates(address);

    if (!geo.found) {
      return res.json({
        found: false,
        provider: geo.provider,
        cached: Boolean(geo.cached),
        message:
          'Could not locate this address automatically. Please include your area/city/pincode, retry GPS, or pin directly on the map.',
      });
    }

    const { latitude, longitude, displayName, provider, cached } = geo;
    const settings = await getOrCreateStoreSettings();

    let deliveryCheck = {
      locationConfigured: settings.isLocationConfigured(),
      eligible: false,
      distanceKm: null,
      allowedRadiusKm: settings.deliveryRadiusKm,
      estimatedDeliveryTime: '',
      message: 'Shop location is not configured yet by the store owner.',
    };

    if (settings.isLocationConfigured()) {
      const rawDistance = calculateDistanceKm(
        settings.shopLocation.latitude,
        settings.shopLocation.longitude,
        latitude,
        longitude
      );
      const distanceKm = roundDistanceKm(rawDistance);
      const eligible = rawDistance <= settings.deliveryRadiusKm;
      deliveryCheck = {
        locationConfigured: true,
        eligible,
        distanceKm,
        allowedRadiusKm: settings.deliveryRadiusKm,
        estimatedDeliveryTime:
          eligible && settings.acceptingOrders
            ? settings.estimatedDeliveryTime || '20–30 minutes'
            : '',
        message: eligible
          ? 'Great! Mahesh Kirana and General Store delivers to your location.'
          : `Sorry, Mahesh Kirana and General Store currently delivers only within ${settings.deliveryRadiusKm} km of our shop.`,
      };
    }

    return res.json({
      found: true,
      latitude,
      longitude,
      displayName,
      provider,
      cached: Boolean(cached),
      deliveryCheck,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;


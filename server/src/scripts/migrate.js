import 'dotenv/config';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { connectDatabase } from '../config/db.js';
import { Product } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { User } from '../models/User.js';
import { StoreSettings } from '../models/StoreSettings.js';

/**
 * Idempotent database migration to backfill new fields on existing documents
 * without touching or overwriting existing values.
 */
async function runMigration() {
  await connectDatabase(process.env.MONGODB_URI);

  const [prodRes, prodSmartRes, orderRes, orderDelivRes, userRes] = await Promise.all([
    Product.updateMany(
      { translations: { $exists: false } },
      {
        $set: {
          translations: { hi: { name: '', description: '' }, mr: { name: '', description: '' } },
          searchKeywords: [],
        },
      }
    ),
    Product.updateMany(
      { reservedStock: { $exists: false } },
      {
        $set: {
          costPrice: 0,
          reservedStock: 0,
          expiredStock: 0,
          hasExpiryTracking: false,
          nearestExpiryDate: null,
          activeDiscountPrice: null,
          activeDiscountPercent: 0,
        },
      }
    ),
    Order.updateMany(
      { orderSource: { $exists: false } },
      {
        $set: {
          orderSource: 'web',
          pickupSlot: '',
          pickupCode: '',
          estimatedPrepTime: '',
        },
      }
    ),
    Order.updateMany(
      { deliveryAssignment: { $exists: false } },
      {
        $set: {
          reservedReleased: false,
          deliveryAssignment: {
            deliveryPerson: null,
            deliveryPersonUser: null,
            deliveryPersonName: '',
            deliveryPersonPhone: '',
            status: 'unassigned',
          },
        },
      }
    ),
    User.updateMany(
      { preferredLanguage: { $exists: false } },
      { $set: { preferredLanguage: 'en' } }
    ),
    User.updateMany(
      { smsConsent: { $exists: false } },
      { $set: { smsConsent: false, smsConsentUpdatedAt: null } }
    ),
  ]);

  const usersWithoutUnsubToken = await User.find({
    $or: [{ smsUnsubscribeToken: { $exists: false } }, { smsUnsubscribeToken: '' }],
  });
  for (const u of usersWithoutUnsubToken) {
    u.smsUnsubscribeToken = crypto.randomBytes(12).toString('hex');
    await u.save();
  }

  const settings = await StoreSettings.findOne({ key: 'default' });
  if (settings && (!settings.pickupSlots || settings.pickupSlots.length === 0)) {
    settings.pickupEnabled = true;
    settings.pickupPrepTime = settings.pickupPrepTime || '15–20 minutes';
    settings.pickupSlots = [
      { label: '8:00 AM – 11:00 AM', startHour: 8, endHour: 11, enabled: true },
      { label: '11:00 AM – 2:00 PM', startHour: 11, endHour: 14, enabled: true },
      { label: '2:00 PM – 5:00 PM', startHour: 14, endHour: 17, enabled: true },
      { label: '5:00 PM – 8:00 PM', startHour: 17, endHour: 20, enabled: true },
      { label: '8:00 PM – 10:00 PM', startHour: 20, endHour: 22, enabled: true },
    ];
    await settings.save();
  }

  console.log('Migration complete:', {
    productsUpdated: prodRes.modifiedCount + prodSmartRes.modifiedCount,
    ordersUpdated: orderRes.modifiedCount + orderDelivRes.modifiedCount,
    usersUpdated: userRes.modifiedCount,
  });

  await mongoose.disconnect();
}

runMigration().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});


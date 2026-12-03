import bcrypt from 'bcryptjs';
import { StoreSettings } from '../models/StoreSettings.js';
import { User } from '../models/User.js';
import { normalizeIndianPhone } from './phone.js';

export async function getOrCreateStoreSettings() {
  let settings = await StoreSettings.findOne({ key: 'default' });
  if (!settings) {
    settings = await StoreSettings.create({
      key: 'default',
      shopName: 'Mahesh Kirana and General Store',
      // Shop location intentionally starts unconfigured (null) — owner sets real coordinates in Admin Settings
      shopLocation: {
        latitude: null,
        longitude: null,
        addressText: '',
        landmark: '',
      },
      deliveryRadiusKm: 3,
      estimatedDeliveryTime: '20–30 minutes',
      deliveryFee: 20,
      freeDeliveryAbove: 0,
      minOrderValue: 100,
    });
  }
  return settings;
}

export async function ensureInitialAdmin() {
  const existingAdmin = await User.findOne({ role: 'admin' });
  if (existingAdmin) return existingAdmin;

  const rawPhone = process.env.ADMIN_PHONE || '9876543210';
  const phone = normalizeIndianPhone(rawPhone) || '9876543210';
  const password = process.env.ADMIN_PASSWORD || 'ChangeMe@123';
  const name = process.env.ADMIN_NAME || 'Mahesh Store Owner';

  const existingByPhone = await User.findOne({ phone });
  if (existingByPhone) {
    existingByPhone.role = 'admin';
    await existingByPhone.save();
    return existingByPhone;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  return User.create({
    name,
    phone,
    passwordHash,
    role: 'admin',
  });
}


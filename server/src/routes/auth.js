import express from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { normalizeIndianPhone } from '../utils/phone.js';
import { requireAuth, requireAdmin, signAuthToken } from '../middleware/auth.js';

const router = express.Router();

function serializeUser(user) {
  return {
    id: user._id,
    name: user.name,
    phone: user.phone,
    role: user.role,
    preferredLanguage: user.preferredLanguage || 'en',
    smsConsent: Boolean(user.smsConsent),
    smsConsentUpdatedAt: user.smsConsentUpdatedAt || null,
    smsUnsubscribeToken: user.smsUnsubscribeToken || '',
    savedAddress: user.savedAddress,
    savedLocation: user.savedLocation,
  };
}

router.post('/register', async (req, res, next) => {
  try {
    const { name, phone, password, smsConsent } = req.body;
    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ message: 'Please enter your full name (at least 2 characters).' });
    }
    const normalizedPhone = normalizeIndianPhone(phone);
    if (!normalizedPhone) {
      return res.status(400).json({
        message: 'Please enter a valid 10-digit Indian mobile number.',
      });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters long.' });
    }

    const existing = await User.findOne({ phone: normalizedPhone });
    if (existing) {
      return res.status(409).json({
        message: 'An account with this mobile number already exists. Please log in.',
      });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const explicitOptIn = smsConsent === true;
    const user = await User.create({
      name: String(name).trim(),
      phone: normalizedPhone,
      passwordHash,
      role: 'customer',
      smsConsent: explicitOptIn,
      smsConsentUpdatedAt: explicitOptIn ? new Date() : null,
      smsUnsubscribeToken: crypto.randomBytes(12).toString('hex'),
    });

    const token = signAuthToken(user);
    return res.status(201).json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { phone, password, adminOnly } = req.body;
    const normalizedPhone = normalizeIndianPhone(phone);
    if (!normalizedPhone || !password) {
      return res.status(400).json({ message: 'Mobile number and password are required.' });
    }

    const user = await User.findOne({ phone: normalizedPhone });
    if (!user) {
      return res.status(401).json({ message: 'Invalid mobile number or password.' });
    }

    const isMatch = await bcrypt.compare(String(password), user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid mobile number or password.' });
    }

    if (adminOnly && !['admin', 'operator'].includes(user.role)) {
      return res.status(403).json({
        message: 'This login is restricted to Mahesh Kirana shop owner and operator accounts.',
      });
    }

    const token = signAuthToken(user);
    return res.json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: serializeUser(req.user) });
});

router.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const { name, savedAddress, savedLocation, preferredLanguage, smsConsent } = req.body;
    if (name && String(name).trim().length >= 2) {
      req.user.name = String(name).trim();
    }
    if (preferredLanguage && ['en', 'hi', 'mr'].includes(preferredLanguage)) {
      req.user.preferredLanguage = preferredLanguage;
    }
    if (typeof smsConsent === 'boolean') {
      req.user.smsConsent = smsConsent;
      req.user.smsConsentUpdatedAt = new Date();
      if (!req.user.smsUnsubscribeToken) {
        req.user.smsUnsubscribeToken = crypto.randomBytes(12).toString('hex');
      }
    }
    if (savedAddress && typeof savedAddress === 'object') {
      req.user.savedAddress = {
        fullAddress: String(savedAddress.fullAddress || '').trim(),
        landmark: String(savedAddress.landmark || '').trim(),
        pincode: String(savedAddress.pincode || '').trim(),
      };
    }
    if (
      savedLocation &&
      typeof savedLocation.latitude === 'number' &&
      typeof savedLocation.longitude === 'number'
    ) {
      req.user.savedLocation = {
        latitude: savedLocation.latitude,
        longitude: savedLocation.longitude,
      };
    }
    await req.user.save();
    return res.json({ user: serializeUser(req.user) });
  } catch (err) {
    return next(err);
  }
});

// Admin-only staff account creation/listing (operators & delivery personnel)
router.get('/staff', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const staff = await User.find({ role: { $in: ['admin', 'operator', 'delivery'] } })
      .select('-passwordHash')
      .sort({ role: 1, name: 1 })
      .lean();
    return res.json({ staff });
  } catch (err) {
    return next(err);
  }
});

router.post('/staff', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { name, phone, password, role = 'operator' } = req.body || {};
    if (!['operator', 'delivery', 'admin'].includes(role)) {
      return res.status(400).json({ message: 'Role must be operator, delivery, or admin.' });
    }
    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ message: 'Valid staff name is required.' });
    }
    const normalizedPhone = normalizeIndianPhone(phone);
    if (!normalizedPhone) {
      return res.status(400).json({ message: 'Valid 10-digit Indian mobile number is required.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters long.' });
    }

    const existing = await User.findOne({ phone: normalizedPhone });
    if (existing) {
      return res.status(409).json({ message: 'A user with this mobile number already exists.' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const created = await User.create({
      name: String(name).trim(),
      phone: normalizedPhone,
      passwordHash,
      role,
      smsUnsubscribeToken: crypto.randomBytes(12).toString('hex'),
    });

    return res.status(201).json({ user: serializeUser(created) });
  } catch (err) {
    return next(err);
  }
});

export default router;


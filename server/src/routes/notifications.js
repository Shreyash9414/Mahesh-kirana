import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { Notification } from '../models/Notification.js';
import { PushSubscription } from '../models/PushSubscription.js';
import { ExpoPushToken } from '../models/ExpoPushToken.js';
import { getVapidPublicKey } from '../utils/notificationService.js';

const router = express.Router();

router.get('/vapid-public-key', async (_req, res, next) => {
  try {
    const publicKey = await getVapidPublicKey();
    return res.json({ publicKey });
  } catch (err) {
    return next(err);
  }
});

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const notifications = await Notification.find({ recipient: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50);
    const unreadCount = await Notification.countDocuments({
      recipient: req.user._id,
      isRead: false,
    });
    return res.json({ notifications, unreadCount });
  } catch (err) {
    return next(err);
  }
});

router.patch('/read-all', async (req, res, next) => {
  try {
    await Notification.updateMany(
      { recipient: req.user._id, isRead: false },
      { $set: { isRead: true } }
    );
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/read', async (req, res, next) => {
  try {
    const notif = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user._id },
      { $set: { isRead: true } },
      { new: true }
    );
    if (!notif) {
      return res.status(404).json({ message: 'Notification not found.' });
    }
    return res.json({ notification: notif });
  } catch (err) {
    return next(err);
  }
});

router.post('/subscribe', async (req, res, next) => {
  try {
    const { endpoint, keys } = req.body || {};
    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      return res.status(400).json({ message: 'Invalid push subscription payload.' });
    }

    const sub = await PushSubscription.findOneAndUpdate(
      { endpoint },
      {
        user: req.user._id,
        role: req.user.role,
        endpoint,
        keys: {
          p256dh: keys.p256dh,
          auth: keys.auth,
        },
      },
      { upsert: true, new: true }
    );

    return res.status(201).json({ subscription: sub });
  } catch (err) {
    return next(err);
  }
});

router.delete('/unsubscribe', async (req, res, next) => {
  try {
    const { endpoint } = req.body || {};
    if (endpoint) {
      await PushSubscription.deleteOne({ endpoint, user: req.user._id });
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.post('/expo-token', async (req, res, next) => {
  try {
    const { token, platform } = req.body || {};
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ message: 'Valid Expo push token is required.' });
    }
    const saved = await ExpoPushToken.findOneAndUpdate(
      { token },
      {
        user: req.user._id,
        role: req.user.role,
        token,
        platform: platform || 'unknown',
      },
      { upsert: true, new: true }
    );
    return res.status(201).json({ expoToken: saved });
  } catch (err) {
    return next(err);
  }
});

router.delete('/expo-token', async (req, res, next) => {
  try {
    const { token } = req.body || {};
    if (token) {
      await ExpoPushToken.deleteOne({ token, user: req.user._id });
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

export default router;


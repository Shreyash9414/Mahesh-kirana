import express from 'express';
import { Reminder } from '../models/Reminder.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Notification } from '../models/Notification.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { emitToUser } from '../utils/socket.js';
import { sendReminderEmail } from '../utils/emailService.js';

const router = express.Router();

const FREQUENCY_DAYS = {
  weekly: 7,
  fortnightly: 14,
  monthly: 30,
};

function computeNextDate(baseDate, frequency, preferredTime = '09:00') {
  const days = FREQUENCY_DAYS[frequency] || 7;
  const next = new Date(baseDate || Date.now());
  next.setDate(next.getDate() + days);
  const [hh, mm] = String(preferredTime || '09:00').split(':').map(Number);
  if (Number.isFinite(hh) && Number.isFinite(mm)) {
    next.setHours(hh, mm, 0, 0);
  }
  return next;
}

export async function processDueReminders() {
  const now = new Date();
  const due = await Reminder.find({
    status: 'active',
    nextReminderAt: { $lte: now },
  }).populate('items.product');

  const processed = [];
  for (const rem of due) {
    const validItems = rem.items.filter((i) => i.product);
    if (validItems.length === 0) continue;

    const itemSummary = validItems
      .map((i) => `${i.product.name} (${i.product.unit}) x ${i.quantity}`)
      .join(', ');

    const notification = await Notification.create({
      recipient: rem.customer,
      recipientRole: 'customer',
      order: rem._id,
      orderNumber: `REM-${rem._id.toString().slice(-5).toUpperCase()}`,
      stage: 'reminder',
      title: `Reorder Reminder: ${rem.title}`,
      message: `Time to restock: ${itemSummary}. Open Reminders to review & add to cart.`,
      metadata: {
        itemsSummary: itemSummary,
      },
    });

    emitToUser(rem.customer, 'reminder_due', { reminder: rem, notification });

    if (rem.email) {
      await sendReminderEmail({
        to: rem.email,
        subject: `Mahesh Kirana Reminder: ${rem.title}`,
        text: `Hello,\n\nIt's time for your ${rem.frequency} grocery restock at Mahesh Kirana and General Store:\n${itemSummary}\n\nVisit your Reminders page to review prices and add items to your cart.`,
      });
    }

    rem.lastNotifiedAt = now;
    rem.nextReminderAt = computeNextDate(now, rem.frequency, rem.preferredTime);
    await rem.save();
    processed.push(rem._id);
  }
  return processed;
}

router.use(requireAuth);

router.get('/my', async (req, res, next) => {
  try {
    const [reminders, pastOrders] = await Promise.all([
      Reminder.find({ customer: req.user._id })
        .populate('items.product')
        .sort({ createdAt: -1 }),
      Order.find({
        customer: req.user._id,
        status: { $nin: ['cancelled', 'rejected'] },
      })
        .sort({ createdAt: -1 })
        .limit(20),
    ]);

    // Suggest regularly purchased products from customer's order history
    const freqMap = new Map();
    for (const order of pastOrders) {
      for (const item of order.items) {
        const pid = item.product?.toString();
        if (!pid) continue;
        const curr = freqMap.get(pid) || { productId: pid, orderCount: 0, lastQty: item.quantity };
        curr.orderCount += 1;
        freqMap.set(pid, curr);
      }
    }

    const topProductIds = Array.from(freqMap.values())
      .sort((a, b) => b.orderCount - a.orderCount)
      .slice(0, 6)
      .map((x) => x.productId);

    const suggestedDocs = await Product.find({ _id: { $in: topProductIds } });
    const suggestedProducts = suggestedDocs.map((p) => ({
      product: p,
      orderCount: freqMap.get(p._id.toString())?.orderCount || 1,
      suggestedQty: freqMap.get(p._id.toString())?.lastQty || 1,
    }));

    return res.json({ reminders, suggestedProducts });
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const {
      title,
      items = [],
      frequency = 'weekly',
      preferredTime = '09:00',
      nextReminderDate,
      email = '',
    } = req.body || {};

    if (!['weekly', 'fortnightly', 'monthly'].includes(frequency)) {
      return res.status(400).json({ message: 'Frequency must be weekly, fortnightly, or monthly.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Select at least one product for your reminder.' });
    }

    const cleanItems = items.map((i) => ({
      product: i.productId || i.product,
      quantity: Math.max(1, Number(i.quantity || 1)),
    }));

    let nextDate;
    if (nextReminderDate) {
      nextDate = new Date(nextReminderDate);
      if (Number.isNaN(nextDate.getTime())) {
        return res.status(400).json({ message: 'Invalid reminder date.' });
      }
      const [hh, mm] = String(preferredTime || '09:00').split(':').map(Number);
      if (Number.isFinite(hh) && Number.isFinite(mm)) {
        nextDate.setHours(hh, mm, 0, 0);
      }
    } else {
      nextDate = computeNextDate(new Date(), frequency, preferredTime);
    }

    const reminder = await Reminder.create({
      customer: req.user._id,
      title: String(title || 'Regular Grocery Restock').trim(),
      items: cleanItems,
      frequency,
      preferredTime: String(preferredTime || '09:00'),
      nextReminderAt: nextDate,
      status: 'active',
      email: String(email || '').trim(),
    });

    const populated = await Reminder.findById(reminder._id).populate('items.product');
    return res.status(201).json({ reminder: populated });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const reminder = await Reminder.findOne({ _id: req.params.id, customer: req.user._id });
    if (!reminder) {
      return res.status(404).json({ message: 'Reminder not found.' });
    }

    const { title, frequency, preferredTime, nextReminderDate, status, email, items } = req.body || {};
    if (title !== undefined && String(title).trim()) reminder.title = String(title).trim();
    if (frequency && ['weekly', 'fortnightly', 'monthly'].includes(frequency)) {
      reminder.frequency = frequency;
    }
    if (preferredTime !== undefined) reminder.preferredTime = String(preferredTime);
    if (status && ['active', 'paused'].includes(status)) reminder.status = status;
    if (email !== undefined) reminder.email = String(email).trim();
    if (Array.isArray(items) && items.length > 0) {
      reminder.items = items.map((i) => ({
        product: i.productId || i.product,
        quantity: Math.max(1, Number(i.quantity || 1)),
      }));
    }
    if (nextReminderDate) {
      const parsed = new Date(nextReminderDate);
      if (!Number.isNaN(parsed.getTime())) {
        const [hh, mm] = String(reminder.preferredTime || '09:00').split(':').map(Number);
        if (Number.isFinite(hh) && Number.isFinite(mm)) parsed.setHours(hh, mm, 0, 0);
        reminder.nextReminderAt = parsed;
      }
    }

    await reminder.save();
    const populated = await Reminder.findById(reminder._id).populate('items.product');
    return res.json({ reminder: populated });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const deleted = await Reminder.findOneAndDelete({
      _id: req.params.id,
      customer: req.user._id,
    });
    if (!deleted) {
      return res.status(404).json({ message: 'Reminder not found.' });
    }
    return res.json({ message: 'Reminder deleted.' });
  } catch (err) {
    return next(err);
  }
});

router.post('/process-due', requireAdmin, async (_req, res, next) => {
  try {
    const processedIds = await processDueReminders();
    return res.json({ processedCount: processedIds.length, processedIds });
  } catch (err) {
    return next(err);
  }
});

router.get('/admin', requireAdmin, async (_req, res, next) => {
  try {
    const reminders = await Reminder.find()
      .populate('customer', 'name phone')
      .populate('items.product', 'name unit price')
      .sort({ nextReminderAt: 1 })
      .limit(100);
    return res.json({ reminders });
  } catch (err) {
    return next(err);
  }
});

export default router;


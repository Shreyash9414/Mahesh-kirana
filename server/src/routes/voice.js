import express from 'express';
import jwt from 'jsonwebtoken';
import { Product } from '../models/Product.js';
import { VoiceSearchLog } from '../models/VoiceSearchLog.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { parseVoiceGroceryQuery } from '../utils/groceryDictionary.js';

const router = express.Router();

function tryGetUserId(req) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return null;
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET || 'dev-only-fallback-secret-change-in-env'
    );
    return decoded.sub || null;
  } catch {
    return null;
  }
}

router.post('/parse', async (req, res, next) => {
  try {
    const { transcript, language = 'en' } = req.body || {};
    const clean = String(transcript || '').trim();
    if (!clean) {
      return res.status(400).json({ message: 'Please speak or enter a grocery request.' });
    }

    const safeLang = ['en', 'hi', 'mr'].includes(language) ? language : 'en';
    const products = await Product.find();
    const matches = parseVoiceGroceryQuery(clean, products);

    const log = await VoiceSearchLog.create({
      user: tryGetUserId(req),
      transcript: clean,
      language: safeLang,
      parsedItems: matches.map((m) => ({
        rawPhrase: m.rawPhrase,
        matchedProduct: m.product._id,
        matchedProductName: m.product.name,
        quantity: m.suggestedQuantity,
      })),
    });

    return res.json({
      logId: log._id,
      transcript: clean,
      language: safeLang,
      matches,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/added', async (req, res, next) => {
  try {
    const count = Math.max(1, Number(req.body?.count || 1));
    await VoiceSearchLog.findByIdAndUpdate(req.params.id, {
      $inc: { addedToCartCount: count },
    });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/analytics', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const [logs, totalSearches, byLanguage] = await Promise.all([
      VoiceSearchLog.find().sort({ createdAt: -1 }).limit(100),
      VoiceSearchLog.countDocuments(),
      VoiceSearchLog.aggregate([
        { $group: { _id: '$language', count: { $sum: 1 }, added: { $sum: '$addedToCartCount' } } },
      ]),
    ]);

    return res.json({
      totalSearches,
      byLanguage,
      logs,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;


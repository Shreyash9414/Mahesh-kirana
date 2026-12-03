import express from 'express';
import { Product, PRODUCT_CATEGORIES } from '../models/Product.js';
import { ProductBatch } from '../models/ProductBatch.js';
import { InventoryLog } from '../models/InventoryLog.js';
import { requireAuth, requireAdmin, requireStaff } from '../middleware/auth.js';
import {
  uploadProductImage,
  saveUploadedProductPhoto,
  deleteLocalUploadIfAny,
} from '../middleware/upload.js';
import { deleteFromCloudinary } from '../config/cloudinary.js';
import { adjustSingleProductStock, syncProductExpiryState } from '../utils/stockService.js';
import { broadcastEvent } from '../utils/sse.js';
import { expandSearchTerms } from '../utils/groceryDictionary.js';

const router = express.Router();

async function syncAnyExpiredProductBatches() {
  const now = new Date();
  const expiredProductIds = await ProductBatch.distinct('product', {
    status: 'active',
    expiryDate: { $lte: now },
  });
  for (const pid of expiredProductIds) {
    await syncProductExpiryState(pid);
  }
}

router.get('/categories', (_req, res) => {
  res.json({ categories: PRODUCT_CATEGORIES });
});

router.get('/', async (req, res, next) => {
  try {
    const { search, category, featured, stockStatus } = req.query;
    const filter = {};

    if (category && category !== 'All') {
      filter.category = category;
    }

    if (featured === 'true') {
      filter.isFeatured = true;
    }

    if (search && String(search).trim()) {
      const terms = expandSearchTerms(search);
      const orClauses = [];
      for (const term of terms) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escaped, 'i');
        orClauses.push(
          { name: regex },
          { description: regex },
          { sku: regex },
          { category: regex },
          { 'translations.hi.name': regex },
          { 'translations.mr.name': regex },
          { 'translations.hi.description': regex },
          { 'translations.mr.description': regex },
          { searchKeywords: regex }
        );
      }
      filter.$or = orClauses;
    }

    await syncAnyExpiredProductBatches();
    const products = await Product.find(filter).sort({ isFeatured: -1, createdAt: -1 });

    let filtered = products;
    if (stockStatus && stockStatus !== 'all') {
      filtered = products.filter((p) => {
        if (stockStatus === 'in_stock') return p.stockStatus === 'In Stock';
        if (stockStatus === 'low_stock') return p.stockStatus === 'Low Stock';
        if (stockStatus === 'out_of_stock') return p.stockStatus === 'Out of Stock';
        if (stockStatus === 'unavailable') return !p.isAvailable;
        return true;
      });
    }

    return res.json({ products: filtered });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    await syncProductExpiryState(req.params.id);
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ message: 'Product not found.' });
    }
    return res.json({ product });
  } catch (err) {
    return next(err);
  }
});

function parseBoolean(val, fallback) {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'boolean') return val;
  return String(val).toLowerCase() === 'true';
}

router.post(
  '/',
  requireAuth,
  requireStaff,
  uploadProductImage.single('photo'),
  async (req, res, next) => {
    try {
      const {
        name,
        description,
        category,
        price,
        costPrice,
        mrp,
        unit,
        stock,
        lowStockThreshold,
        isAvailable,
        isFeatured,
        sku,
        imageUrl,
      } = req.body;

      if (!name || !String(name).trim()) {
        return res.status(400).json({ message: 'Product name is required.' });
      }
      if (!PRODUCT_CATEGORIES.includes(category)) {
        return res.status(400).json({ message: 'Please select a valid product category.' });
      }
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return res.status(400).json({ message: 'Please enter a valid selling price in ₹.' });
      }
      if (!unit || !String(unit).trim()) {
        return res.status(400).json({ message: 'Product unit (e.g. 500 g, 1 kg) is required.' });
      }
      const parsedStock = stock !== undefined && stock !== '' ? Number(stock) : 0;
      if (!Number.isInteger(parsedStock) || parsedStock < 0) {
        return res
          .status(400)
          .json({ message: 'Stock quantity must be a whole number (0 or greater).' });
      }

      let finalImageUrl = String(imageUrl || '').trim();
      let imagePublicId = '';
      if (req.file) {
        const uploaded = await saveUploadedProductPhoto(req.file);
        finalImageUrl = uploaded.url;
        imagePublicId = uploaded.publicId || '';
      }

      const parsedMrp = mrp !== undefined && mrp !== '' && mrp !== null ? Number(mrp) : null;
      const parsedCostPrice =
        costPrice !== undefined && costPrice !== '' && costPrice !== null ? Number(costPrice) : 0;
      const parsedThreshold =
        lowStockThreshold !== undefined && lowStockThreshold !== ''
          ? Math.max(0, Number(lowStockThreshold))
          : 5;

      let parsedTranslations = { hi: { name: '', description: '' }, mr: { name: '', description: '' } };
      if (req.body.translations) {
        try {
          const tObj =
            typeof req.body.translations === 'string'
              ? JSON.parse(req.body.translations)
              : req.body.translations;
          parsedTranslations = {
            hi: {
              name: String(tObj?.hi?.name || '').trim(),
              description: String(tObj?.hi?.description || '').trim(),
            },
            mr: {
              name: String(tObj?.mr?.name || '').trim(),
              description: String(tObj?.mr?.description || '').trim(),
            },
          };
        } catch {
          // ignore invalid JSON
        }
      }

      let parsedKeywords = [];
      if (req.body.searchKeywords) {
        parsedKeywords = Array.isArray(req.body.searchKeywords)
          ? req.body.searchKeywords.map((k) => String(k).trim().toLowerCase()).filter(Boolean)
          : String(req.body.searchKeywords)
              .split(',')
              .map((k) => k.trim().toLowerCase())
              .filter(Boolean);
      }

      const product = await Product.create({
        name: String(name).trim(),
        description: String(description || '').trim(),
        category,
        price: parsedPrice,
        costPrice: Number.isFinite(parsedCostPrice) && parsedCostPrice >= 0 ? parsedCostPrice : 0,
        mrp: Number.isFinite(parsedMrp) && parsedMrp >= 0 ? parsedMrp : null,
        unit: String(unit).trim(),
        stock: parsedStock,
        lowStockThreshold: Number.isFinite(parsedThreshold) ? parsedThreshold : 5,
        isAvailable: parseBoolean(isAvailable, true),
        isFeatured: parseBoolean(isFeatured, false),
        sku: String(sku || '').trim(),
        imageUrl: finalImageUrl,
        imagePublicId,
        translations: parsedTranslations,
        searchKeywords: parsedKeywords,
      });

      if (parsedStock > 0) {
        await InventoryLog.create({
          product: product._id,
          productName: product.name,
          sku: product.sku || '',
          action: 'initial_stock',
          quantityChange: parsedStock,
          previousStock: 0,
          newStock: parsedStock,
          note: 'Initial stock added with new product',
          performedBy: req.user._id,
          performedByName: req.user.name,
        });
      }

      broadcastEvent('products_updated', { action: 'created', productId: product._id });
      return res.status(201).json({ product });
    } catch (err) {
      return next(err);
    }
  }
);

router.put(
  '/:id',
  requireAuth,
  requireStaff,
  uploadProductImage.single('photo'),
  async (req, res, next) => {
    try {
      const existing = await Product.findById(req.params.id);
      if (!existing) {
        return res.status(404).json({ message: 'Product not found.' });
      }

      const {
        name,
        description,
        category,
        price,
        costPrice,
        mrp,
        unit,
        stock,
        lowStockThreshold,
        isAvailable,
        isFeatured,
        sku,
      } = req.body;

      if (name !== undefined) {
        if (!String(name).trim()) {
          return res.status(400).json({ message: 'Product name cannot be empty.' });
        }
        existing.name = String(name).trim();
      }
      if (description !== undefined) existing.description = String(description).trim();
      if (category !== undefined) {
        if (!PRODUCT_CATEGORIES.includes(category)) {
          return res.status(400).json({ message: 'Invalid product category.' });
        }
        existing.category = category;
      }
      if (price !== undefined) {
        const parsedPrice = Number(price);
        if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
          return res.status(400).json({ message: 'Price must be 0 or greater.' });
        }
        existing.price = parsedPrice;
      }
      if (costPrice !== undefined && costPrice !== '') {
        const parsedCost = Number(costPrice);
        if (!Number.isFinite(parsedCost) || parsedCost < 0) {
          return res.status(400).json({ message: 'Cost price must be 0 or greater.' });
        }
        existing.costPrice = parsedCost;
      }
      if (mrp !== undefined) {
        if (mrp === '' || mrp === null) {
          existing.mrp = null;
        } else {
          const parsedMrp = Number(mrp);
          if (!Number.isFinite(parsedMrp) || parsedMrp < 0) {
            return res.status(400).json({ message: 'MRP must be 0 or greater.' });
          }
          existing.mrp = parsedMrp;
        }
      }
      if (unit !== undefined) {
        if (!String(unit).trim()) {
          return res.status(400).json({ message: 'Unit cannot be empty.' });
        }
        existing.unit = String(unit).trim();
      }
      if (lowStockThreshold !== undefined && lowStockThreshold !== '') {
        const threshold = Number(lowStockThreshold);
        if (!Number.isInteger(threshold) || threshold < 0) {
          return res.status(400).json({ message: 'Low stock threshold must be 0 or greater.' });
        }
        existing.lowStockThreshold = threshold;
      }
      if (isAvailable !== undefined) existing.isAvailable = parseBoolean(isAvailable, existing.isAvailable);
      if (isFeatured !== undefined) existing.isFeatured = parseBoolean(isFeatured, existing.isFeatured);
      if (sku !== undefined) existing.sku = String(sku).trim();
      if (req.body.translations !== undefined) {
        try {
          const tObj =
            typeof req.body.translations === 'string'
              ? JSON.parse(req.body.translations)
              : req.body.translations;
          existing.translations = {
            hi: {
              name: String(tObj?.hi?.name ?? existing.translations?.hi?.name ?? '').trim(),
              description: String(
                tObj?.hi?.description ?? existing.translations?.hi?.description ?? ''
              ).trim(),
            },
            mr: {
              name: String(tObj?.mr?.name ?? existing.translations?.mr?.name ?? '').trim(),
              description: String(
                tObj?.mr?.description ?? existing.translations?.mr?.description ?? ''
              ).trim(),
            },
          };
        } catch {
          // ignore
        }
      }
      if (req.body.searchKeywords !== undefined) {
        existing.searchKeywords = Array.isArray(req.body.searchKeywords)
          ? req.body.searchKeywords.map((k) => String(k).trim().toLowerCase()).filter(Boolean)
          : String(req.body.searchKeywords)
              .split(',')
              .map((k) => k.trim().toLowerCase())
              .filter(Boolean);
      }

      let stockDelta = 0;
      let previousStock = existing.stock;
      if (stock !== undefined && stock !== '') {
        const parsedStock = Number(stock);
        if (!Number.isInteger(parsedStock) || parsedStock < 0) {
          return res.status(400).json({ message: 'Stock cannot be negative.' });
        }
        stockDelta = parsedStock - existing.stock;
        existing.stock = parsedStock;
      }

      if (req.file) {
        const oldUrl = existing.imageUrl;
        const oldPublicId = existing.imagePublicId;
        const uploaded = await saveUploadedProductPhoto(req.file);
        existing.imageUrl = uploaded.url;
        existing.imagePublicId = uploaded.publicId || '';
        await deleteFromCloudinary(oldPublicId);
        await deleteLocalUploadIfAny(oldUrl);
      }

      await existing.save();

      if (stockDelta !== 0) {
        await InventoryLog.create({
          product: existing._id,
          productName: existing.name,
          sku: existing.sku || '',
          action: stockDelta > 0 ? 'restock' : 'manual_adjust',
          quantityChange: stockDelta,
          previousStock,
          newStock: existing.stock,
          note: 'Updated via product edit',
          performedBy: req.user._id,
          performedByName: req.user.name,
        });
      }

      broadcastEvent('products_updated', { action: 'updated', productId: existing._id });
      return res.json({ product: existing });
    } catch (err) {
      return next(err);
    }
  }
);

router.patch('/:id/stock', requireAuth, requireStaff, async (req, res, next) => {
  try {
    const { delta, stock, note } = req.body;
    let change = delta !== undefined ? Number(delta) : null;

    if (change === null && stock !== undefined) {
      const current = await Product.findById(req.params.id);
      if (!current) {
        return res.status(404).json({ message: 'Product not found.' });
      }
      const target = Number(stock);
      if (!Number.isInteger(target) || target < 0) {
        return res.status(400).json({ message: 'Stock must be a whole number (0 or greater).' });
      }
      change = target - current.stock;
    }

    if (change === 0) {
      const current = await Product.findById(req.params.id);
      return res.json({ product: current });
    }

    const updated = await adjustSingleProductStock({
      productId: req.params.id,
      delta: change,
      action: change > 0 ? 'restock' : 'manual_adjust',
      note: note || (change > 0 ? 'Manual stock increase' : 'Manual stock reduction'),
      performedBy: req.user._id,
      performedByName: req.user.name,
    });

    broadcastEvent('products_updated', { action: 'stock_adjusted', productId: updated._id });
    return res.json({ product: updated });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/availability', requireAuth, requireStaff, async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ message: 'Product not found.' });
    }
    product.isAvailable =
      req.body.isAvailable !== undefined ? Boolean(req.body.isAvailable) : !product.isAvailable;
    await product.save();
    broadcastEvent('products_updated', { action: 'availability_changed', productId: product._id });
    return res.json({ product });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/translations', requireAuth, requireStaff, async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ message: 'Product not found.' });
    }
    const { translations, searchKeywords } = req.body || {};
    if (translations && typeof translations === 'object') {
      product.translations = {
        hi: {
          name: String(translations.hi?.name ?? product.translations?.hi?.name ?? '').trim(),
          description: String(
            translations.hi?.description ?? product.translations?.hi?.description ?? ''
          ).trim(),
        },
        mr: {
          name: String(translations.mr?.name ?? product.translations?.mr?.name ?? '').trim(),
          description: String(
            translations.mr?.description ?? product.translations?.mr?.description ?? ''
          ).trim(),
        },
      };
    }
    if (Array.isArray(searchKeywords)) {
      product.searchKeywords = searchKeywords
        .map((k) => String(k).trim().toLowerCase())
        .filter(Boolean);
    }
    await product.save();
    broadcastEvent('products_updated', { action: 'translations_updated', productId: product._id });
    return res.json({ product });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) {
      return res.status(404).json({ message: 'Product not found.' });
    }

    await deleteFromCloudinary(product.imagePublicId);
    await deleteLocalUploadIfAny(product.imageUrl);

    if (product.stock > 0) {
      await InventoryLog.create({
        product: product._id,
        productName: product.name,
        sku: product.sku || '',
        action: 'product_deleted',
        quantityChange: -product.stock,
        previousStock: product.stock,
        newStock: 0,
        note: 'Product deleted from catalog',
        performedBy: req.user._id,
        performedByName: req.user.name,
      });
    }

    broadcastEvent('products_updated', { action: 'deleted', productId: product._id });
    return res.json({ message: 'Product deleted successfully.' });
  } catch (err) {
    return next(err);
  }
});

export default router;


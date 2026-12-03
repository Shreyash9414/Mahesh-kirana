import mongoose from 'mongoose';

export const PRODUCT_CATEGORIES = [
  'Groceries',
  'Dairy',
  'Snacks',
  'Beverages',
  'Personal Care',
  'Household Essentials',
];

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1000,
    },
    category: {
      type: String,
      required: true,
      enum: PRODUCT_CATEGORIES,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    costPrice: {
      type: Number,
      min: 0,
      default: 0,
    },
    mrp: {
      type: Number,
      min: 0,
      default: null,
    },
    unit: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    stock: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    reservedStock: {
      type: Number,
      min: 0,
      default: 0,
    },
    expiredStock: {
      type: Number,
      min: 0,
      default: 0,
    },
    hasExpiryTracking: {
      type: Boolean,
      default: false,
    },
    nearestExpiryDate: {
      type: Date,
      default: null,
    },
    activeDiscountPrice: {
      type: Number,
      min: 0,
      default: null,
    },
    activeDiscountPercent: {
      type: Number,
      min: 0,
      max: 90,
      default: 0,
    },
    activeDiscountBatchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProductBatch',
      default: null,
    },
    lowStockThreshold: {
      type: Number,
      min: 0,
      default: 5,
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    sku: {
      type: String,
      trim: true,
      default: '',
    },
    imageUrl: {
      type: String,
      default: '',
    },
    imagePublicId: {
      type: String,
      default: '',
    },
    translations: {
      hi: {
        name: { type: String, default: '', trim: true },
        description: { type: String, default: '', trim: true },
      },
      mr: {
        name: { type: String, default: '', trim: true },
        description: { type: String, default: '', trim: true },
      },
    },
    searchKeywords: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

productSchema.virtual('stockStatus').get(function getStockStatus() {
  if (!this.isAvailable || this.stock <= 0) {
    return 'Out of Stock';
  }
  if (this.stock <= this.lowStockThreshold) {
    return 'Low Stock';
  }
  return 'In Stock';
});

productSchema.index({ name: 'text', description: 'text', sku: 'text' });
productSchema.index({ category: 1, isAvailable: 1 });
productSchema.index({ stock: 1, lowStockThreshold: 1 });
productSchema.index({ nearestExpiryDate: 1 });

export const Product = mongoose.model('Product', productSchema);


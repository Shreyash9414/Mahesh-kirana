import mongoose from 'mongoose';

const nearExpiryDiscountSchema = new mongoose.Schema(
  {
    discountPercent: { type: Number, min: 0, max: 90, default: 0 },
    discountedPrice: { type: Number, min: 0, default: null },
    status: {
      type: String,
      enum: ['none', 'pending_approval', 'approved', 'rejected'],
      default: 'none',
    },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    requestedByName: { type: String, default: '' },
    requestedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedByName: { type: String, default: '' },
    approvedAt: { type: Date, default: null },
    note: { type: String, default: '' },
  },
  { _id: false }
);

const productBatchSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true,
    },
    batchNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    manufacturingDate: {
      type: Date,
      default: null,
    },
    expiryDate: {
      type: Date,
      required: true,
      index: true,
    },
    initialQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    remainingQuantity: {
      type: Number,
      required: true,
      min: 0,
      index: true,
    },
    costPrice: {
      type: Number,
      min: 0,
      default: 0,
    },
    supplier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      default: null,
    },
    purchaseOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'depleted', 'expired', 'disposed'],
      default: 'active',
      index: true,
    },
    nearExpiryDiscount: {
      type: nearExpiryDiscountSchema,
      default: () => ({}),
    },
    expiryAlertNotified: {
      type: Boolean,
      default: false,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    addedByName: {
      type: String,
      default: 'Admin',
    },
  },
  { timestamps: true }
);

productBatchSchema.index({ product: 1, expiryDate: 1, remainingQuantity: 1 });
productBatchSchema.index({ product: 1, batchNumber: 1 });

export const ProductBatch = mongoose.model('ProductBatch', productBatchSchema);


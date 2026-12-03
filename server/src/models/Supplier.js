import mongoose from 'mongoose';

const suppliedProductSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    sku: { type: String, default: '' },
    defaultPurchasePrice: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

const supplierSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    companyName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 140,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      match: /^[6-9]\d{9}$/,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      default: '',
      maxlength: 300,
    },
    gstNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    paymentTerms: {
      type: String,
      trim: true,
      default: 'On Delivery',
      maxlength: 80,
    },
    suppliedProducts: {
      type: [suppliedProductSchema],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    notes: {
      type: String,
      default: '',
      maxlength: 400,
    },
  },
  { timestamps: true }
);

supplierSchema.index({ name: 1, isActive: 1 });
supplierSchema.index({ phone: 1 });

export const Supplier = mongoose.model('Supplier', supplierSchema);


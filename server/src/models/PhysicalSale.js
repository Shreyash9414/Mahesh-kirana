import mongoose from 'mongoose';

const physicalSaleItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    name: { type: String, required: true },
    unit: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    costPrice: { type: Number, default: 0, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true, min: 0 },
    batchAllocations: [
      {
        batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductBatch', default: null },
        batchNumber: { type: String, default: '' },
        quantity: { type: Number, min: 1 },
        costPrice: { type: Number, default: 0, min: 0 },
      },
    ],
  },
  { _id: false }
);

const physicalSaleSchema = new mongoose.Schema(
  {
    receiptNumber: {
      type: String,
      required: true,
      unique: true,
    },
    items: {
      type: [physicalSaleItemSchema],
      validate: [(val) => val.length > 0, 'Sale must contain at least one item'],
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    paymentMethod: {
      type: String,
      enum: ['Cash', 'UPI'],
      default: 'Cash',
    },
    customerPhone: {
      type: String,
      default: '',
    },
    note: {
      type: String,
      default: '',
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

physicalSaleSchema.index({ createdAt: -1 });

export const PhysicalSale = mongoose.model('PhysicalSale', physicalSaleSchema);


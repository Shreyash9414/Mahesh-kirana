import mongoose from 'mongoose';

const poItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productName: { type: String, required: true },
    sku: { type: String, default: '' },
    unit: { type: String, required: true },
    orderedQuantity: { type: Number, required: true, min: 1 },
    receivedQuantity: { type: Number, default: 0, min: 0 },
    purchasePrice: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const receiptItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    purchasePrice: { type: Number, min: 0, default: 0 },
    batchNumber: { type: String, default: '' },
    manufacturingDate: { type: Date, default: null },
    expiryDate: { type: Date, default: null },
  },
  { _id: false }
);

const receiptLogSchema = new mongoose.Schema(
  {
    receiptNumber: { type: String, required: true },
    receiptKey: { type: String, default: '' },
    receivedAt: { type: Date, default: Date.now },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    verifiedByName: { type: String, required: true },
    invoiceNumber: { type: String, default: '' },
    note: { type: String, default: '' },
    items: { type: [receiptItemSchema], default: [] },
  },
  { _id: false }
);

const purchaseOrderSchema = new mongoose.Schema(
  {
    poNumber: {
      type: String,
      required: true,
      unique: true,
    },
    supplier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true,
      index: true,
    },
    supplierName: { type: String, required: true },
    companyName: { type: String, default: '' },
    status: {
      type: String,
      enum: ['draft', 'approved', 'sent', 'partially_received', 'received', 'cancelled'],
      default: 'draft',
      index: true,
    },
    items: {
      type: [poItemSchema],
      validate: [(val) => val.length > 0, 'Purchase order must include at least one item'],
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    expectedDeliveryDate: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      default: '',
      maxlength: 500,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedByName: { type: String, default: '' },
    approvedAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, default: '' },
    receipts: {
      type: [receiptLogSchema],
      default: [],
    },
  },
  { timestamps: true }
);

purchaseOrderSchema.index({ createdAt: -1 });
purchaseOrderSchema.index({ supplier: 1, status: 1 });
purchaseOrderSchema.index({ 'receipts.receiptKey': 1 });

export const PurchaseOrder = mongoose.model('PurchaseOrder', purchaseOrderSchema);


import mongoose from 'mongoose';

const udhaarTransactionSchema = new mongoose.Schema(
  {
    account: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'UdhaarAccount',
      required: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      enum: ['credit_purchase', 'payment', 'adjustment'],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    direction: {
      type: String,
      enum: ['debit', 'credit'], // debit increases balance owed, credit reduces balance owed
      required: true,
    },
    balanceBefore: {
      type: Number,
      required: true,
      min: 0,
    },
    balanceAfter: {
      type: Number,
      required: true,
      min: 0,
    },
    paymentMethod: {
      type: String,
      enum: ['Cash', 'UPI', 'Credit', 'Adjustment'],
      default: 'Cash',
    },
    receiptNumber: {
      type: String,
      required: true,
      unique: true,
    },
    referenceOrderNumber: {
      type: String,
      default: '',
    },
    note: {
      type: String,
      default: '',
    },
    idempotencyKey: {
      type: String,
      sparse: true,
      unique: true,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    performedByName: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

udhaarTransactionSchema.index({ account: 1, createdAt: -1 });
udhaarTransactionSchema.index({ customer: 1, createdAt: -1 });

export const UdhaarTransaction = mongoose.model('UdhaarTransaction', udhaarTransactionSchema);


import mongoose from 'mongoose';

const udhaarRequestSchema = new mongoose.Schema(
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
    requestType: {
      type: String,
      enum: ['payment_confirmation', 'ledger_correction'],
      required: true,
    },
    amount: {
      type: Number,
      default: 0,
      min: 0,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    adminResponse: {
      type: String,
      default: '',
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

udhaarRequestSchema.index({ status: 1, createdAt: -1 });

export const UdhaarRequest = mongoose.model('UdhaarRequest', udhaarRequestSchema);


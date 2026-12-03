import mongoose from 'mongoose';

const recipientResultSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    name: { type: String, default: '' },
    phone: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'sent', 'failed', 'unconfigured'],
      default: 'pending',
    },
    providerMessageId: { type: String, default: '' },
    error: { type: String, default: '' },
    sentAt: { type: Date, default: null },
  },
  { _id: false }
);

const smsCampaignSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    category: {
      type: String,
      enum: ['festival', 'new_product', 'discount', 'announcement'],
      default: 'festival',
    },
    festivalKey: {
      type: String,
      default: '',
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 640,
    },
    dltTemplateId: {
      type: String,
      trim: true,
      default: '',
    },
    targetAudience: {
      type: String,
      enum: ['all_opted_in', 'selected', 'delivery_area'],
      default: 'all_opted_in',
    },
    selectedCustomerIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    deliveryAreaMaxKm: {
      type: Number,
      default: 3,
    },
    deliveryAreaKeyword: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: [
        'draft',
        'scheduled',
        'sending',
        'sent',
        'partially_failed',
        'failed',
        'unconfigured',
        'cancelled',
      ],
      default: 'draft',
    },
    scheduledAt: {
      type: Date,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    recipientCount: {
      type: Number,
      default: 0,
    },
    sentCount: {
      type: Number,
      default: 0,
    },
    failedCount: {
      type: Number,
      default: 0,
    },
    excludedNonOptInCount: {
      type: Number,
      default: 0,
    },
    provider: {
      type: String,
      default: 'unconfigured',
    },
    providerError: {
      type: String,
      default: '',
    },
    submissionKey: {
      type: String,
      sparse: true,
      unique: true,
    },
    recipients: {
      type: [recipientResultSchema],
      default: [],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    createdByName: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

smsCampaignSchema.index({ createdAt: -1 });
smsCampaignSchema.index({ status: 1, scheduledAt: 1 });

export const SmsCampaign = mongoose.model('SmsCampaign', smsCampaignSchema);


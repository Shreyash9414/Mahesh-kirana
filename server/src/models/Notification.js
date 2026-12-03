import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    recipientRole: {
      type: String,
      enum: ['customer', 'admin', 'operator', 'delivery'],
      required: true,
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    orderNumber: {
      type: String,
      default: '',
    },
    stage: {
      type: String,
      required: true,
    },
    url: {
      type: String,
      default: '',
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    reason: {
      type: String,
      default: '',
    },
    metadata: {
      customerName: { type: String, default: '' },
      totalAmount: { type: Number, default: 0 },
      itemsSummary: { type: String, default: '' },
      fulfillmentType: { type: String, default: 'delivery' },
      estimatedDeliveryTime: { type: String, default: '' },
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);


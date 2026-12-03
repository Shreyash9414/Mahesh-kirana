import mongoose from 'mongoose';

const reminderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },
  },
  { _id: false }
);

const reminderSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    items: {
      type: [reminderItemSchema],
      validate: [(v) => v.length > 0, 'At least one product is required'],
    },
    frequency: {
      type: String,
      enum: ['weekly', 'fortnightly', 'monthly'],
      default: 'weekly',
    },
    preferredTime: {
      type: String,
      default: '09:00',
    },
    nextReminderAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ['active', 'paused'],
      default: 'active',
    },
    email: {
      type: String,
      trim: true,
      default: '',
    },
    lastNotifiedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

reminderSchema.index({ customer: 1, status: 1 });
reminderSchema.index({ status: 1, nextReminderAt: 1 });

export const Reminder = mongoose.model('Reminder', reminderSchema);


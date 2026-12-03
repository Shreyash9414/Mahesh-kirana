import mongoose from 'mongoose';

const expoPushTokenSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['customer', 'admin'],
      required: true,
    },
    token: {
      type: String,
      required: true,
      unique: true,
    },
    platform: {
      type: String,
      default: 'unknown',
    },
  },
  { timestamps: true }
);

expoPushTokenSchema.index({ user: 1 });

export const ExpoPushToken = mongoose.model('ExpoPushToken', expoPushTokenSchema);


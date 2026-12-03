import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    phone: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      match: /^[6-9]\d{9}$/,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ['customer', 'admin', 'operator', 'delivery'],
      default: 'customer',
    },
    preferredLanguage: {
      type: String,
      enum: ['en', 'hi', 'mr'],
      default: 'en',
    },
    smsConsent: {
      type: Boolean,
      default: false,
    },
    smsConsentUpdatedAt: {
      type: Date,
      default: null,
    },
    smsUnsubscribeToken: {
      type: String,
      default: '',
    },
    savedAddress: {
      fullAddress: { type: String, default: '' },
      landmark: { type: String, default: '' },
      pincode: { type: String, default: '' },
    },
    savedLocation: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
    },
  },
  { timestamps: true }
);

export const User = mongoose.model('User', userSchema);


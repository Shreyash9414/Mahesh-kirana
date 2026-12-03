import mongoose from 'mongoose';

const geocodeCacheSchema = new mongoose.Schema(
  {
    normalizedQuery: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    found: {
      type: Boolean,
      default: true,
    },
    latitude: {
      type: Number,
      default: null,
    },
    longitude: {
      type: Number,
      default: null,
    },
    displayName: {
      type: String,
      default: '',
    },
    provider: {
      type: String,
      default: 'cache',
    },
  },
  { timestamps: true }
);

// Automatically expire cached geocodes after 30 days
geocodeCacheSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const GeocodeCache = mongoose.model('GeocodeCache', geocodeCacheSchema);


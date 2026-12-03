import mongoose from 'mongoose';

const voiceSearchLogSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    transcript: {
      type: String,
      required: true,
      trim: true,
    },
    language: {
      type: String,
      enum: ['en', 'hi', 'mr'],
      default: 'en',
    },
    parsedItems: [
      {
        rawPhrase: { type: String, default: '' },
        matchedProduct: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Product',
          default: null,
        },
        matchedProductName: { type: String, default: '' },
        quantity: { type: Number, default: 1 },
      },
    ],
    addedToCartCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

voiceSearchLogSchema.index({ createdAt: -1 });

export const VoiceSearchLog = mongoose.model('VoiceSearchLog', voiceSearchLogSchema);


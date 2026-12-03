import mongoose from 'mongoose';

const storeSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
    },
    shopName: {
      type: String,
      default: 'Mahesh Kirana and General Store',
      trim: true,
    },
    shopLocation: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      addressText: { type: String, default: '' },
      landmark: { type: String, default: '' },
    },
    deliveryRadiusKm: {
      type: Number,
      enum: [2, 3],
      default: 3,
    },
    estimatedDeliveryTime: {
      type: String,
      default: '20–30 minutes',
      trim: true,
    },
    deliveryFee: {
      type: Number,
      default: 20,
      min: 0,
    },
    freeDeliveryAbove: {
      type: Number,
      default: 0,
      min: 0,
    },
    minOrderValue: {
      type: Number,
      default: 100,
      min: 0,
    },
    contactPhone: {
      type: String,
      default: '',
    },
    whatsappNumber: {
      type: String,
      default: '',
    },
    openingHours: {
      type: String,
      default: '7:00 AM – 10:00 PM',
    },
    acceptingOrders: {
      type: Boolean,
      default: true,
    },
    pickupEnabled: {
      type: Boolean,
      default: true,
    },
    pickupPrepTime: {
      type: String,
      default: '15–20 minutes',
      trim: true,
    },
    pickupSlots: {
      type: [
        {
          label: { type: String, required: true },
          startHour: { type: Number, required: true },
          endHour: { type: Number, required: true },
          enabled: { type: Boolean, default: true },
        },
      ],
      default: () => [
        { label: '8:00 AM – 11:00 AM', startHour: 8, endHour: 11, enabled: true },
        { label: '11:00 AM – 2:00 PM', startHour: 11, endHour: 14, enabled: true },
        { label: '2:00 PM – 5:00 PM', startHour: 14, endHour: 17, enabled: true },
        { label: '5:00 PM – 8:00 PM', startHour: 17, endHour: 20, enabled: true },
        { label: '8:00 PM – 10:00 PM', startHour: 20, endHour: 22, enabled: true },
      ],
    },
    onlinePaymentEnabled: {
      type: Boolean,
      default: false,
    },
    upiId: {
      type: String,
      default: '',
    },
    vapidPublicKey: {
      type: String,
      default: '',
    },
    vapidPrivateKey: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

storeSettingsSchema.methods.isLocationConfigured = function isLocationConfigured() {
  return (
    typeof this.shopLocation?.latitude === 'number' &&
    typeof this.shopLocation?.longitude === 'number' &&
    Number.isFinite(this.shopLocation.latitude) &&
    Number.isFinite(this.shopLocation.longitude)
  );
};

export const StoreSettings = mongoose.model('StoreSettings', storeSettingsSchema);


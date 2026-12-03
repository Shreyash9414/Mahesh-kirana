import mongoose from 'mongoose';

const deliveryPersonSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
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
    vehicleType: {
      type: String,
      enum: ['Bike', 'Scooter', 'Cycle', 'Van'],
      default: 'Bike',
    },
    vehicleNumber: {
      type: String,
      trim: true,
      default: '',
    },
    isAvailable: {
      type: Boolean,
      default: true,
      index: true,
    },
    availabilityStatus: {
      type: String,
      enum: ['available', 'busy', 'offline'],
      default: 'available',
    },
    maxActiveOrders: {
      type: Number,
      min: 1,
      max: 20,
      default: 3,
    },
    // Explicit consent required from delivery person before tracking GPS location
    locationSharingEnabled: {
      type: Boolean,
      default: false,
    },
    currentLocation: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      updatedAt: { type: Date, default: null },
    },
    activeOrderIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Order',
      },
    ],
    totalDeliveriesCompleted: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

deliveryPersonSchema.index({ isAvailable: 1, availabilityStatus: 1 });
deliveryPersonSchema.index({ user: 1 });

export const DeliveryPerson = mongoose.model('DeliveryPerson', deliveryPersonSchema);


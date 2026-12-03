import mongoose from 'mongoose';

export const ORDER_STATUSES = [
  'placed',
  'accepted',
  'preparing',
  'ready_for_delivery',
  'ready_for_pickup',
  'out_for_delivery',
  'delivered',
  'rejected',
  'cancelled',
];

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    name: { type: String, required: true },
    unit: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    costPrice: { type: Number, default: 0, min: 0 },
    discountApplied: { type: Number, default: 0, min: 0 },
    imageUrl: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true, min: 0 },
    batchAllocations: [
      {
        batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductBatch', default: null },
        batchNumber: { type: String, default: '' },
        quantity: { type: Number, min: 1 },
        costPrice: { type: Number, default: 0, min: 0 },
      },
    ],
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
    },
    customerPhone: {
      type: String,
      required: true,
      match: /^[6-9]\d{9}$/,
    },
    fulfillmentType: {
      type: String,
      enum: ['delivery', 'pickup'],
      default: 'delivery',
    },
    orderSource: {
      type: String,
      enum: ['web', 'whatsapp', 'mobile'],
      default: 'web',
    },
    whatsappSubmissionHash: {
      type: String,
      default: '',
      index: true,
    },
    whatsappMessageSnapshot: {
      type: String,
      default: '',
    },
    pickupSlot: {
      type: String,
      default: '',
    },
    pickupCode: {
      type: String,
      default: '',
    },
    pickupVerifiedAt: {
      type: Date,
      default: null,
    },
    estimatedPrepTime: {
      type: String,
      default: '',
    },
    deliveryAddress: {
      fullAddress: { type: String, default: '' },
      landmark: { type: String, default: '' },
      pincode: { type: String, default: '' },
    },
    customerLocation: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
    },
    distanceKm: {
      type: Number,
      default: null,
    },
    estimatedDeliveryTime: {
      type: String,
      default: '',
    },
    items: {
      type: [orderItemSchema],
      validate: [(val) => val.length > 0, 'Order must contain at least one item'],
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    deliveryFee: {
      type: Number,
      required: true,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    paymentMethod: {
      type: String,
      enum: ['COD', 'UPI'],
      default: 'COD',
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid'],
      default: 'pending',
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'placed',
    },
    stockRestored: {
      type: Boolean,
      default: false,
    },
    reservedReleased: {
      type: Boolean,
      default: false,
    },
    deliveryAssignment: {
      deliveryPerson: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'DeliveryPerson',
        default: null,
      },
      deliveryPersonUser: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      deliveryPersonName: { type: String, default: '' },
      deliveryPersonPhone: { type: String, default: '' },
      status: {
        type: String,
        enum: ['unassigned', 'assigned', 'accepted', 'rejected', 'picked_up', 'out_for_delivery', 'delivered'],
        default: 'unassigned',
      },
      assignedAt: { type: Date, default: null },
      respondedAt: { type: Date, default: null },
      pickedUpAt: { type: Date, default: null },
      outForDeliveryAt: { type: Date, default: null },
      deliveredAt: { type: Date, default: null },
      rejectionReason: { type: String, default: '' },
      estimatedMinutes: { type: Number, default: null },
      distanceToCustomerKm: { type: Number, default: null },
    },
    notes: {
      type: String,
      default: '',
    },
    cancellationReason: {
      type: String,
      default: '',
    },
    statusHistory: [
      {
        status: { type: String, required: true },
        note: { type: String, default: '' },
        changedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

orderSchema.index({ createdAt: -1 });
orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ 'deliveryAssignment.deliveryPerson': 1, status: 1 });

export const Order = mongoose.model('Order', orderSchema);


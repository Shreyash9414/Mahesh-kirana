import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ArrowLeft,
  MapPin,
  Phone,
  XCircle,
  Clock,
  BellRing,
  Store,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch, getSseUrl } from '../api/client.js';
import { useNotifications } from '../context/NotificationContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatINR, formatIndianPhone } from '../utils/format.js';
import { OrderStatusBadge } from '../components/StatusBadge.jsx';

const DELIVERY_STEPS = [
  { key: 'placed', label: 'Order Placed' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready_for_delivery', label: 'Ready' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

const PICKUP_STEPS = [
  { key: 'placed', label: 'Placed' },
  { key: 'accepted', label: 'Confirmed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready_for_pickup', label: 'Ready for Pickup' },
  { key: 'delivered', label: 'Collected' },
];

export default function OrderDetailPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const justConfirmed = searchParams.get('confirmed') === '1';
  const { lastOrderUpdate, pushSupported, pushPermission, enableBrowserNotifications } =
    useNotifications();
  const { t } = useLanguage();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [pushFeedback, setPushFeedback] = useState('');
  const [error, setError] = useState('');

  const loadOrder = useCallback(async () => {
    try {
      const data = await apiFetch(`/api/orders/${id}`);
      setOrder(data.order);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadOrder();
    const src = new EventSource(getSseUrl());
    src.addEventListener('orders_updated', loadOrder);
    return () => src.close();
  }, [loadOrder]);

  useEffect(() => {
    if (lastOrderUpdate?.order?._id === id) {
      setOrder(lastOrderUpdate.order);
    }
  }, [lastOrderUpdate, id]);

  const handleEnablePush = async () => {
    const res = await enableBrowserNotifications();
    if (res.ok) {
      setPushFeedback('Browser notifications enabled! We will alert you as your order progresses.');
    } else if (res.reason === 'denied') {
      setPushFeedback('Notification permission was denied in your browser.');
    }
  };

  const handleCancel = async () => {
    if (!window.confirm('Are you sure you want to cancel this order?')) return;
    setCancelling(true);
    setError('');
    try {
      const data = await apiFetch(`/api/orders/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by customer' }),
      });
      setOrder(data.order);
    } catch (err) {
      setError(err.message);
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center">
        <p className="text-rose-600 font-semibold">{error || 'Order not found.'}</p>
        <Link to="/orders" className="text-emerald-700 underline text-sm mt-2 inline-block">
          Back to My Orders
        </Link>
      </div>
    );
  }

  const canCustomerCancel = ['placed', 'accepted'].includes(order.status);
  const steps = order.fulfillmentType === 'pickup' ? PICKUP_STEPS : DELIVERY_STEPS;
  const activeStepIdx = steps.findIndex((s) => s.key === order.status);
  const isTerminated = ['cancelled', 'rejected'].includes(order.status);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <Link
        to="/orders"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-emerald-700"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to {t.myOrders}
      </Link>

      {justConfirmed && (
        <div className="rounded-2xl bg-emerald-600 text-white p-5 flex items-start gap-3 shadow-sm">
          <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-extrabold text-lg">Order Placed Successfully!</h2>
            <p className="text-sm text-emerald-50 mt-0.5">
              Thank you for shopping with Mahesh Kirana and General Store. Your order{' '}
              <strong>{order.orderNumber}</strong> has been received and inventory is reserved.
            </p>
          </div>
        </div>
      )}

      {pushSupported && pushPermission === 'default' && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm text-emerald-950">
            <BellRing className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Get Instant Order Status Notifications</p>
              <p className="text-xs text-emerald-800">
                Allow browser notifications so we can alert you when your order is accepted, packed, and out for delivery.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleEnablePush}
            className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shrink-0 cursor-pointer"
          >
            Allow Notifications
          </button>
        </div>
      )}

      {pushFeedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
          {pushFeedback}
        </div>
      )}

      {/* Store Pickup Verification Code & QR Code */}
      {order.fulfillmentType === 'pickup' && order.pickupCode && !isTerminated && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase text-emerald-800 flex items-center gap-1.5">
              <Store className="w-4 h-4" />
              {t.pickupCodeLabel}
            </p>
            <p className="text-3xl font-extrabold text-emerald-950 tracking-wider">
              {order.pickupCode}
            </p>
            {order.pickupSlot && (
              <p className="text-xs font-semibold text-emerald-900">
                Pickup Slot: {order.pickupSlot}
              </p>
            )}
            {order.estimatedPrepTime && (
              <p className="text-xs text-emerald-800">
                {t.prepTimeLabel}: {order.estimatedPrepTime}
              </p>
            )}
            <p className="text-xs text-emerald-700">
              Show this code or QR at the Mahesh Kirana counter when collecting your order.
            </p>
          </div>
          <div className="bg-white p-3 rounded-2xl border border-emerald-200">
            <QRCodeSVG
              value={JSON.stringify({
                orderNumber: order.orderNumber,
                pickupCode: order.pickupCode,
              })}
              size={112}
            />
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs text-slate-500">Order Reference</p>
            <h1 className="text-xl font-extrabold text-slate-900">{order.orderNumber}</h1>
            <p className="text-xs text-slate-500 mt-1">
              Placed on {new Date(order.createdAt).toLocaleString('en-IN')}
            </p>
            {order.estimatedDeliveryTime && !isTerminated && order.status !== 'delivered' && (
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 mt-1.5">
                <Clock className="w-3.5 h-3.5" />
                Estimated Delivery Time: {order.estimatedDeliveryTime}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <OrderStatusBadge status={order.status} />
            {canCustomerCancel && (
              <button
                type="button"
                onClick={handleCancel}
                disabled={cancelling}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                {cancelling ? 'Cancelling...' : 'Cancel Order'}
              </button>
            )}
          </div>
        </div>

        {/* Visual Progress Stepper */}
        {!isTerminated ? (
          <div
            className={`grid gap-2 py-2 ${
              steps.length === 5 ? 'grid-cols-5' : 'grid-cols-3 sm:grid-cols-6'
            }`}
          >
            {steps.map((step, idx) => {
              const completed = activeStepIdx >= idx;
              return (
                <div key={step.key} className="text-center space-y-1.5">
                  <div
                    className={`h-2 rounded-full transition-colors ${
                      completed ? 'bg-emerald-600' : 'bg-slate-200'
                    }`}
                  />
                  <p
                    className={`text-[11px] font-semibold ${
                      completed ? 'text-emerald-800' : 'text-slate-400'
                    }`}
                  >
                    {step.label}
                  </p>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            <p className="font-bold capitalize">
              {t.orderStatuses[order.status] || order.status}
            </p>
            {order.cancellationReason && (
              <p className="text-xs mt-0.5">Reason: {order.cancellationReason}</p>
            )}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
            <p className="text-xs font-semibold text-slate-500 uppercase">Customer &amp; Contact</p>
            <p className="font-bold text-slate-900">{order.customerName}</p>
            <p className="text-slate-600 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-emerald-600" />
              {formatIndianPhone(order.customerPhone)}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
            <p className="text-xs font-semibold text-slate-500 uppercase">
              {order.fulfillmentType === 'pickup' ? t.storePickup : 'Delivery Address'}
            </p>
            {order.fulfillmentType === 'pickup' ? (
              <p className="text-slate-700">
                Collect in person from Mahesh Kirana and General Store
                {order.pickupSlot ? ` (${order.pickupSlot})` : ''}
              </p>
            ) : (
              <>
                <p className="text-slate-800 flex items-start gap-1.5">
                  <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{order.deliveryAddress?.fullAddress}</span>
                </p>
                {order.distanceKm !== null && (
                  <p className="text-xs text-emerald-700 font-medium">
                    Distance from store: {order.distanceKm} km
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* Status Timeline */}
        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-3">Order Status History</h3>
          <div className="space-y-2.5">
            {(order.statusHistory || []).map((entry, idx) => (
              <div key={idx} className="flex items-start gap-3 text-sm">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-600 mt-1.5 shrink-0" />
                <div>
                  <p className="font-semibold text-slate-900 capitalize">
                    {t.orderStatuses[entry.status] || entry.status.replace(/_/g, ' ')}
                  </p>
                  <p className="text-xs text-slate-500">
                    {entry.note} • {new Date(entry.changedAt).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Items List */}
        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-2">Ordered Items</h3>
          <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
            {order.items.map((item, idx) => (
              <div key={idx} className="px-4 py-3 flex items-center justify-between text-sm bg-white">
                <div>
                  <p className="font-semibold text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500">
                    {item.unit} × {item.quantity} ({formatINR(item.price)} each)
                  </p>
                </div>
                <span className="font-bold text-slate-900">{formatINR(item.lineTotal)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Payment Summary */}
        <div className="border-t border-slate-200 pt-4 space-y-1.5 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>{t.subtotal}</span>
            <span>{formatINR(order.subtotal)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>{t.deliveryFee}</span>
            <span>{order.deliveryFee === 0 ? 'FREE' : formatINR(order.deliveryFee)}</span>
          </div>
          <div className="flex justify-between text-base font-extrabold text-slate-900 pt-1">
            <span>{t.totalAmount} ({order.paymentMethod})</span>
            <span>{formatINR(order.totalAmount)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  MapPin,
  Truck,
  Store,
  AlertTriangle,
  CheckCircle2,
  MessageCircle,
  Phone,
  ShoppingBag,
  RefreshCw,
  Clock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { apiFetch } from '../api/client.js';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppOrderUrl,
  computeWhatsAppSubmissionHash,
  formatINR,
  formatIndianPhone,
} from '../utils/format.js';
import LocationPickerModal from '../components/LocationPickerModal.jsx';

export default function CartCheckoutPage() {
  const { user } = useAuth();
  const { items, subtotal, clearCart, updateQuantity } = useCart();
  const {
    settings,
    customerLocation,
    setCustomerLocation,
    deliveryCheck,
    detectCurrentLocation,
    locationStatus,
    locationError,
    fetchProducts,
  } = useStore();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [fulfillmentType, setFulfillmentType] = useState('delivery');
  const [pickupSlotsInfo, setPickupSlotsInfo] = useState(null);
  const [pickupSlot, setPickupSlot] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [notes, setNotes] = useState('');
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [geocodingAddress, setGeocodingAddress] = useState(false);
  const [addressLookupMsg, setAddressLookupMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const verifiedAddressCacheRef = useRef(new Map());

  useEffect(() => {
    apiFetch('/api/settings/pickup-slots')
      .then((data) => {
        setPickupSlotsInfo(data);
        const firstAvailable = (data.slots || []).find((s) => s.available);
        if (firstAvailable) {
          setPickupSlot((prev) => prev || firstAvailable.label);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user) {
      setCustomerName((prev) => prev || user.name || '');
      setCustomerPhone((prev) => prev || user.phone || '');
      if (user.savedAddress?.fullAddress) {
        setFullAddress((prev) => prev || user.savedAddress.fullAddress);
        setLandmark((prev) => prev || user.savedAddress.landmark || '');
        setPincode((prev) => prev || user.savedAddress.pincode || '');
      }
      if (
        !customerLocation &&
        locationStatus === 'idle' &&
        typeof user.savedLocation?.latitude === 'number' &&
        typeof user.savedLocation?.longitude === 'number'
      ) {
        setCustomerLocation({
          latitude: user.savedLocation.latitude,
          longitude: user.savedLocation.longitude,
          label: 'Saved Delivery Location',
        });
      }
    }
  }, [user]);

  const handleVerifyTypedAddress = async () => {
    const query = [fullAddress, landmark, pincode].filter(Boolean).join(', ').trim();
    if (query.length < 4) {
      setAddressLookupMsg('Please type your street, area, or pincode first.');
      return;
    }
    const cacheKey = query.toLowerCase();
    if (verifiedAddressCacheRef.current.has(cacheKey)) {
      const cached = verifiedAddressCacheRef.current.get(cacheKey);
      if (cached.found) {
        await setCustomerLocation({
          latitude: cached.latitude,
          longitude: cached.longitude,
          label: cached.displayName,
        });
      } else {
        setAddressLookupMsg(cached.message);
      }
      return;
    }

    setGeocodingAddress(true);
    setAddressLookupMsg('');
    try {
      const res = await apiFetch('/api/settings/geocode', {
        method: 'POST',
        body: JSON.stringify({ address: query }),
      });
      verifiedAddressCacheRef.current.set(cacheKey, res);
      if (!res.found) {
        setAddressLookupMsg(
          res.message ||
            'Could not pinpoint that address automatically. Please click "Pick Location on Map" to pin your location.'
        );
      } else {
        await setCustomerLocation({
          latitude: res.latitude,
          longitude: res.longitude,
          label: res.displayName,
        });
      }
    } catch (err) {
      setAddressLookupMsg(err.message || 'Address lookup failed. Please pin your location on the map.');
    } finally {
      setGeocodingAddress(false);
    }
  };

  const deliveryFee =
    fulfillmentType === 'pickup' || items.length === 0
      ? 0
      : settings?.freeDeliveryAbove > 0 && subtotal >= settings.freeDeliveryAbove
      ? 0
      : Number(settings?.deliveryFee ?? 20);

  const totalAmount = subtotal + deliveryFee;

  const isDeliveryBelowMin =
    fulfillmentType === 'delivery' &&
    settings?.minOrderValue > 0 &&
    subtotal < settings.minOrderValue;

  const isOutsideRadius =
    fulfillmentType === 'delivery' && deliveryCheck && !deliveryCheck.eligible;

  const canPlaceDelivery =
    fulfillmentType === 'delivery' &&
    settings?.isLocationConfigured &&
    customerLocation &&
    deliveryCheck?.eligible &&
    !isDeliveryBelowMin;

  const hasAvailableSlot =
    (pickupSlotsInfo?.slots || []).length === 0 ||
    Boolean((pickupSlotsInfo?.slots || []).find((s) => s.label === pickupSlot && s.available));

  const canPlacePickup =
    fulfillmentType === 'pickup' &&
    settings?.pickupEnabled !== false &&
    hasAvailableSlot;

  const canPlaceOrder =
    items.length > 0 && Boolean(user) && (canPlacePickup || canPlaceDelivery);

  const whatsappUrl = buildWhatsAppOrderUrl(
    settings?.whatsappNumber || settings?.contactPhone,
    items,
    {
      customerName,
      customerPhone,
      addressText: fullAddress,
      deliveryFee,
      totalAmount,
      fulfillmentType,
      pickupSlot,
      note:
        fulfillmentType === 'delivery' && isOutsideRadius
          ? `Outside ${deliveryCheck?.allowedRadiusKm} km radius (${deliveryCheck?.distanceKm} km away)`
          : notes,
    }
  );

  const submitOrder = async (source = 'web') => {
    setError('');
    setSubmitting(true);
    try {
      const submissionHash =
        source === 'whatsapp'
          ? computeWhatsAppSubmissionHash(items, fullAddress, fulfillmentType)
          : '';
      const whatsappSnapshot =
        source === 'whatsapp'
          ? buildWhatsAppOrderMessage(items, {
              customerName,
              customerPhone,
              addressText: fullAddress,
              deliveryFee,
              totalAmount,
              fulfillmentType,
              pickupSlot,
              note: notes,
            })
          : '';

      const payload = {
        customerName,
        customerPhone,
        fulfillmentType,
        orderSource: source,
        whatsappSubmissionHash: submissionHash,
        whatsappMessageSnapshot: whatsappSnapshot,
        pickupSlot: fulfillmentType === 'pickup' ? pickupSlot : '',
        deliveryAddress:
          fulfillmentType === 'delivery'
            ? { fullAddress, landmark, pincode }
            : { fullAddress: settings?.shopLocation?.addressText || 'In-store pickup' },
        customerLocation:
          fulfillmentType === 'delivery' && customerLocation
            ? {
                latitude: customerLocation.latitude,
                longitude: customerLocation.longitude,
              }
            : {},
        items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        paymentMethod,
        notes,
      };

      const data = await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (source === 'whatsapp') {
        const confirmedWaUrl = buildWhatsAppOrderUrl(
          settings?.whatsappNumber || settings?.contactPhone,
          items,
          {
            orderNumber: data.order.orderNumber,
            customerName,
            customerPhone,
            addressText: fullAddress,
            deliveryFee,
            totalAmount: data.order.totalAmount,
            fulfillmentType,
            pickupSlot,
            note: notes,
          }
        );
        if (confirmedWaUrl) {
          window.open(confirmedWaUrl, '_blank', 'noopener,noreferrer');
        }
      }

      clearCart();
      await fetchProducts();
      navigate(`/orders/${data.order._id}?confirmed=1`, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlaceOrder = (e) => {
    e.preventDefault();
    submitOrder('web');
  };

  if (items.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-14 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-emerald-50 flex items-center justify-center mx-auto">
          <ShoppingBag className="w-8 h-8 text-emerald-600" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900">Your cart is empty</h1>
        <p className="text-sm text-slate-500">
          Browse groceries at Mahesh Kirana and General Store and add items to proceed to checkout.
        </p>
        <Link
          to="/"
          className="inline-flex px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
        >
          Browse Store
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
      <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-6">Checkout</h1>

      {!user && (
        <div className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-emerald-900 text-sm">
              Please sign in or register to place your order
            </p>
            <p className="text-xs text-emerald-800">
              Your cart items are saved while you log in.
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              to="/login"
              state={{ from: '/checkout' }}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
            >
              Customer Login
            </Link>
            <Link
              to="/register"
              state={{ from: '/checkout' }}
              className="px-4 py-2 rounded-xl bg-white border border-emerald-300 text-emerald-800 text-xs font-semibold hover:bg-emerald-100"
            >
              Register
            </Link>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handlePlaceOrder} className="lg:col-span-2 space-y-6">
          {/* Fulfillment Mode */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h2 className="font-bold text-slate-900">1. Choose {t.homeDelivery} or {t.storePickup}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFulfillmentType('delivery')}
                className={`p-4 rounded-2xl border text-left transition cursor-pointer ${
                  fulfillmentType === 'delivery'
                    ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  <Truck className="w-4 h-4 text-emerald-600" />
                  {t.homeDelivery}
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Within {settings?.deliveryRadiusKm || 3} km of Mahesh Kirana. Fee:{' '}
                  {formatINR(settings?.deliveryFee ?? 20)}.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFulfillmentType('pickup')}
                className={`p-4 rounded-2xl border text-left transition cursor-pointer ${
                  fulfillmentType === 'pickup'
                    ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  <Store className="w-4 h-4 text-emerald-600" />
                  {t.storePickup} (FREE)
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Zero delivery fee. Ready in {pickupSlotsInfo?.pickupPrepTime || settings?.pickupPrepTime || '15–20 minutes'}.
                </p>
              </button>
            </div>
          </div>

          {/* Location & Address OR Store Pickup Slots */}
          {fulfillmentType === 'delivery' ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-slate-900">2. Delivery Location &amp; Address</h2>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={detectCurrentLocation}
                    disabled={locationStatus === 'detecting'}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${locationStatus === 'detecting' ? 'animate-spin' : ''}`}
                    />
                    {locationStatus === 'detecting' ? 'Detecting...' : 'Retry Location Detection'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    {customerLocation ? 'Change on Map' : 'Pick Location on Map'}
                  </button>
                </div>
              </div>

              {!settings?.isLocationConfigured ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm space-y-2">
                  <p className="font-semibold">
                    Shop location is not configured yet for radius verification.
                  </p>
                  <p className="text-xs">
                    Please choose <strong>{t.storePickup}</strong> or contact the shop directly.
                  </p>
                </div>
              ) : !customerLocation ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-950 space-y-2">
                  <p className="font-semibold">
                    {locationError ||
                      `Location not yet verified. We cannot assume your address is within our ${settings.deliveryRadiusKm} km delivery radius.`}
                  </p>
                  <p className="text-xs text-amber-900">
                    Click <strong>Retry Location Detection</strong>, pin your location on the map, or type your delivery address below and click <strong>Verify Typed Address Distance</strong>.
                  </p>
                </div>
              ) : deliveryCheck?.eligible ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{t.deliveryAvailable}</p>
                    <div className="flex flex-wrap gap-3 text-xs mt-1 text-emerald-800">
                      <span>Distance: {deliveryCheck.distanceKm} km</span>
                      {deliveryCheck.estimatedDeliveryTime && (
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Clock className="w-3.5 h-3.5" />
                          Estimated delivery: {deliveryCheck.estimatedDeliveryTime}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ) : deliveryCheck ? (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm space-y-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        Sorry, Mahesh Kirana and General Store currently delivers only within {deliveryCheck.allowedRadiusKm} km of our shop.
                      </p>
                      <p className="text-xs mt-1">
                        Your distance from our store: <strong>{deliveryCheck.distanceKm} km</strong>. Delivery checkout is disabled for addresses outside {deliveryCheck.allowedRadiusKm} km.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setLocModalOpen(true)}
                      className="px-3.5 py-2 rounded-xl bg-white border border-rose-300 text-rose-900 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                    >
                      Change Delivery Location
                    </button>
                    <button
                      type="button"
                      onClick={() => setFulfillmentType('pickup')}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                    >
                      Switch to {t.storePickup}
                    </button>
                    {settings?.contactPhone && (
                      <a
                        href={`tel:+91${settings.contactPhone}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-rose-300 text-rose-800 text-xs font-semibold"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Call {formatIndianPhone(settings.contactPhone)}
                      </a>
                    )}
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Complete Delivery Address *
                  </label>
                  <textarea
                    required={fulfillmentType === 'delivery'}
                    rows={2}
                    value={fullAddress}
                    onChange={(e) => setFullAddress(e.target.value)}
                    placeholder="House / Flat No., Building Name, Street / Mohalla, Area"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Landmark (Optional)
                  </label>
                  <input
                    type="text"
                    value={landmark}
                    onChange={(e) => setLandmark(e.target.value)}
                    placeholder="Near temple, school, etc."
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pincode (Optional)
                  </label>
                  <input
                    type="text"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    placeholder="e.g. 400001"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleVerifyTypedAddress}
                    disabled={geocodingAddress}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                  >
                    {geocodingAddress ? 'Checking Address...' : 'Verify Typed Address Distance'}
                  </button>
                  {addressLookupMsg && (
                    <span className="text-xs text-rose-700">{addressLookupMsg}</span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <h2 className="font-bold text-slate-900">2. {t.storePickup} Details &amp; Slot</h2>
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1">
                <p className="font-bold">{settings?.shopName || 'Mahesh Kirana and General Store'}</p>
                {settings?.shopLocation?.addressText && <p>{settings.shopLocation.addressText}</p>}
                <p>Opening Hours: {settings?.openingHours || '7:00 AM – 10:00 PM'}</p>
                <p className="font-semibold text-emerald-800">
                  {t.prepTimeLabel}: {pickupSlotsInfo?.pickupPrepTime || settings?.pickupPrepTime || '15–20 minutes'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  {t.pickupSlotLabel}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(pickupSlotsInfo?.slots || []).map((slot) => (
                    <button
                      key={slot.label}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => setPickupSlot(slot.label)}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold text-left transition ${
                        !slot.available
                          ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                          : pickupSlot === slot.label
                          ? 'bg-emerald-600 border-emerald-600 text-white cursor-pointer'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300 cursor-pointer'
                      }`}
                    >
                      {slot.label} {!slot.available ? '(Unavailable)' : ''}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Customer Contact & Payment */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h2 className="font-bold text-slate-900">3. Customer Details &amp; Payment</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Customer Name *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="10-digit Indian mobile number"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Delivery / Pickup Instructions (English / हिन्दी / मराठी)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="उदा. गेटवर आल्यावर कॉल करा / घंटी बजाएं..."
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold text-slate-700">Payment Method</p>
              <div className="flex flex-wrap gap-3">
                <label className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-600 bg-emerald-50 text-sm font-semibold text-emerald-900 cursor-pointer">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === 'COD'}
                    onChange={() => setPaymentMethod('COD')}
                  />
                  {fulfillmentType === 'pickup' ? 'Pay at Shop (Cash / UPI)' : 'Cash on Delivery (COD)'}
                </label>

                {settings?.onlinePaymentEnabled && (
                  <label className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === 'UPI'}
                      onChange={() => setPaymentMethod('UPI')}
                    />
                    UPI Payment {settings.upiId ? `(${settings.upiId})` : ''}
                  </label>
                )}
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
                {error}
              </div>
            )}

            {isDeliveryBelowMin && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">
                Minimum order value for home delivery is{' '}
                <strong>{formatINR(settings.minOrderValue)}</strong>. Please add{' '}
                {formatINR(settings.minOrderValue - subtotal)} more or select{' '}
                <strong>{t.storePickup}</strong>.
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="submit"
                disabled={!canPlaceOrder || submitting}
                className="flex-1 py-3.5 px-4 rounded-xl bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submitting
                  ? 'Placing Order...'
                  : isOutsideRadius
                  ? `Delivery Unavailable Outside ${deliveryCheck?.allowedRadiusKm || 3} km`
                  : `${t.confirmOrder} • ${formatINR(totalAmount)}`}
              </button>

              {whatsappUrl && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    if (canPlaceOrder) {
                      submitOrder('whatsapp');
                    } else {
                      window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl border border-emerald-400 bg-emerald-50 text-emerald-800 font-bold text-sm hover:bg-emerald-100 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  {t.orderOnWhatsApp}
                </button>
              )}
            </div>
          </div>
        </form>

        {/* Right: Order Summary */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 h-fit space-y-4">
          <h2 className="font-bold text-slate-900">Order Summary ({items.length})</h2>
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {items.map((item) => (
              <div key={item.productId} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">{item.name}</p>
                  <p className="text-xs text-slate-500">
                    {item.unit} • {formatINR(item.price)} each
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                    className="w-6 h-6 rounded-md border border-slate-200 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="text-xs font-bold w-5 text-center">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                    disabled={item.quantity >= item.stock}
                    className="w-6 h-6 rounded-md border border-slate-200 text-xs font-bold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    +
                  </button>
                  <span className="font-semibold text-slate-900 w-16 text-right">
                    {formatINR(item.price * item.quantity)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-slate-200 pt-3 space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>{t.subtotal}</span>
              <span>{formatINR(subtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>{t.deliveryFee}</span>
              <span>{deliveryFee === 0 ? 'FREE' : formatINR(deliveryFee)}</span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
              <span>{t.totalAmount}</span>
              <span>{formatINR(totalAmount)}</span>
            </div>
          </div>
        </div>
      </div>

      <LocationPickerModal isOpen={locModalOpen} onClose={() => setLocModalOpen(false)} />
    </div>
  );
}

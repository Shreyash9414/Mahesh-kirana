import { useEffect, useState } from 'react';
import { Crosshair, Search, Save, CheckCircle2, MapPin } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { apiFetch } from '../../api/client.js';
import LeafletLocationMap from '../../components/LeafletLocationMap.jsx';

export default function AdminSettingsPage() {
  const { settings, fetchSettings } = useStore();
  const [form, setForm] = useState({
    shopName: 'Mahesh Kirana and General Store',
    latitude: '',
    longitude: '',
    addressText: '',
    landmark: '',
    deliveryRadiusKm: 3,
    estimatedDeliveryTime: '20–30 minutes',
    deliveryFee: '20',
    freeDeliveryAbove: '0',
    minOrderValue: '100',
    contactPhone: '',
    whatsappNumber: '',
    openingHours: '7:00 AM – 10:00 PM',
    acceptingOrders: true,
    pickupEnabled: true,
    pickupPrepTime: '15–20 minutes',
    pickupSlots: [],
    onlinePaymentEnabled: false,
    upiId: '',
  });
  const [addressSearch, setAddressSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (settings) {
      setForm({
        shopName: settings.shopName || 'Mahesh Kirana and General Store',
        latitude:
          typeof settings.shopLocation?.latitude === 'number'
            ? String(settings.shopLocation.latitude)
            : '',
        longitude:
          typeof settings.shopLocation?.longitude === 'number'
            ? String(settings.shopLocation.longitude)
            : '',
        addressText: settings.shopLocation?.addressText || '',
        landmark: settings.shopLocation?.landmark || '',
        deliveryRadiusKm: settings.deliveryRadiusKm || 3,
        estimatedDeliveryTime: settings.estimatedDeliveryTime || '20–30 minutes',
        deliveryFee: String(settings.deliveryFee ?? 20),
        freeDeliveryAbove: String(settings.freeDeliveryAbove ?? 0),
        minOrderValue: String(settings.minOrderValue ?? 100),
        contactPhone: settings.contactPhone || '',
        whatsappNumber: settings.whatsappNumber || '',
        openingHours: settings.openingHours || '7:00 AM – 10:00 PM',
        acceptingOrders: settings.acceptingOrders ?? true,
        pickupEnabled: settings.pickupEnabled ?? true,
        pickupPrepTime: settings.pickupPrepTime || '15–20 minutes',
        pickupSlots: settings.pickupSlots || [],
        onlinePaymentEnabled: settings.onlinePaymentEnabled ?? false,
        upiId: settings.upiId || '',
      });
    }
  }, [settings]);

  const parsedLat = form.latitude !== '' ? Number(form.latitude) : null;
  const parsedLng = form.longitude !== '' ? Number(form.longitude) : null;
  const validCoords =
    typeof parsedLat === 'number' &&
    typeof parsedLng === 'number' &&
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng);

  const handleUseShopGps = () => {
    setErr('');
    if (!navigator.geolocation) {
      setErr('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          latitude: String(Math.round(pos.coords.latitude * 1000000) / 1000000),
          longitude: String(Math.round(pos.coords.longitude * 1000000) / 1000000),
        }));
      },
      () => setErr('Could not detect GPS location. Please search your area or click on the map.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSearchLocation = async () => {
    const clean = addressSearch.trim();
    if (clean.length < 4) {
      setErr('Please enter at least 4 characters to search for your shop address.');
      return;
    }
    setSearching(true);
    setErr('');
    try {
      const res = await apiFetch('/api/settings/geocode', {
        method: 'POST',
        body: JSON.stringify({ address: clean }),
      });
      if (!res.found) {
        setErr(res.message || 'Could not find that address. Try clicking directly on the map.');
      } else {
        setForm((prev) => ({
          ...prev,
          latitude: String(res.latitude),
          longitude: String(res.longitude),
          addressText: prev.addressText || res.displayName,
        }));
      }
    } catch (error) {
      setErr(error.message || 'Map search failed. Please click directly on the map or enter coordinates.');
    } finally {
      setSearching(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          shopName: form.shopName,
          shopLocation: {
            latitude: form.latitude === '' ? null : Number(form.latitude),
            longitude: form.longitude === '' ? null : Number(form.longitude),
            addressText: form.addressText,
            landmark: form.landmark,
          },
          deliveryRadiusKm: Number(form.deliveryRadiusKm),
          estimatedDeliveryTime: form.estimatedDeliveryTime,
          deliveryFee: Number(form.deliveryFee),
          freeDeliveryAbove: Number(form.freeDeliveryAbove),
          minOrderValue: Number(form.minOrderValue),
          contactPhone: form.contactPhone,
          whatsappNumber: form.whatsappNumber,
          openingHours: form.openingHours,
          acceptingOrders: form.acceptingOrders,
          pickupEnabled: form.pickupEnabled,
          pickupPrepTime: form.pickupPrepTime,
          pickupSlots: form.pickupSlots,
          onlinePaymentEnabled: form.onlinePaymentEnabled,
          upiId: form.upiId,
        }),
      });
      await fetchSettings();
      setMsg('Store location, delivery radius, and settings saved successfully.');
    } catch (error) {
      setErr(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Shop Location &amp; Settings</h1>
        <p className="text-sm text-slate-500">
          Set your actual shop coordinates, 2–3 km delivery radius, delivery fees, and contact info
        </p>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {err && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {err}
        </div>
      )}

      {/* Shop Location Section */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <MapPin className="w-5 h-5 text-emerald-600" />
          <h2 className="font-bold text-slate-900">1. Actual Shop Location &amp; Delivery Radius</h2>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={handleUseShopGps}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
          >
            <Crosshair className="w-4 h-4" />
            Detect My Shop GPS
          </button>

          <div className="flex-1 flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={addressSearch}
                onChange={(e) => setAddressSearch(e.target.value)}
                placeholder="Search your shop street / area / city..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={handleSearchLocation}
              disabled={searching}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              {searching ? '...' : 'Locate'}
            </button>
          </div>
        </div>

        <LeafletLocationMap
          selectedLat={validCoords ? parsedLat : null}
          selectedLng={validCoords ? parsedLng : null}
          onSelect={(lat, lng) =>
            setForm((prev) => ({
              ...prev,
              latitude: String(lat),
              longitude: String(lng),
            }))
          }
          shopLat={validCoords ? parsedLat : null}
          shopLng={validCoords ? parsedLng : null}
          radiusKm={Number(form.deliveryRadiusKm)}
          height="280px"
        />
        <p className="text-xs text-slate-500">
          Click on the map or drag the pin to place it right over your shop. The green circle previews your{' '}
          <strong>{form.deliveryRadiusKm} km</strong> delivery boundary.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shop Latitude
            </label>
            <input
              type="number"
              step="any"
              value={form.latitude}
              onChange={(e) => setForm({ ...form, latitude: e.target.value })}
              placeholder="e.g. 19.076000"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shop Longitude
            </label>
            <input
              type="number"
              step="any"
              value={form.longitude}
              onChange={(e) => setForm({ ...form, longitude: e.target.value })}
              placeholder="e.g. 72.877700"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Delivery Radius (2 km or 3 km)
            </label>
            <select
              value={form.deliveryRadiusKm}
              onChange={(e) => setForm({ ...form, deliveryRadiusKm: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white font-semibold"
            >
              <option value={2}>2 km radius</option>
              <option value={3}>3 km radius</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shop Full Address
            </label>
            <input
              type="text"
              value={form.addressText}
              onChange={(e) => setForm({ ...form, addressText: e.target.value })}
              placeholder="Shop No., Market Road, Area, City"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shop Landmark
            </label>
            <input
              type="text"
              value={form.landmark}
              onChange={(e) => setForm({ ...form, landmark: e.target.value })}
              placeholder="Near Bus Stand / Temple"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Charges, Minimum Order & Payments */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <h2 className="font-bold text-slate-900">2. Shop Name, Delivery Charges &amp; Contact</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shop Name
            </label>
            <input
              type="text"
              required
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Delivery Fee (₹)
            </label>
            <input
              type="number"
              min="0"
              value={form.deliveryFee}
              onChange={(e) => setForm({ ...form, deliveryFee: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Minimum Order Value (₹)
            </label>
            <input
              type="number"
              min="0"
              value={form.minOrderValue}
              onChange={(e) => setForm({ ...form, minOrderValue: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Free Delivery Above (₹, 0 = off)
            </label>
            <input
              type="number"
              min="0"
              value={form.freeDeliveryAbove}
              onChange={(e) => setForm({ ...form, freeDeliveryAbove: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Estimated Delivery Time
            </label>
            <input
              type="text"
              value={form.estimatedDeliveryTime}
              onChange={(e) => setForm({ ...form, estimatedDeliveryTime: e.target.value })}
              placeholder="20–30 minutes"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shop Phone Number (10-digit)
            </label>
            <input
              type="tel"
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              placeholder="9876543210"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              WhatsApp Order Number
            </label>
            <input
              type="tel"
              value={form.whatsappNumber}
              onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
              placeholder="9876543210"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Opening Hours
            </label>
            <input
              type="text"
              value={form.openingHours}
              onChange={(e) => setForm({ ...form, openingHours: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-2">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.acceptingOrders}
              onChange={(e) => setForm({ ...form, acceptingOrders: e.target.checked })}
              className="rounded text-emerald-600"
            />
            Currently accepting online orders
          </label>
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.pickupEnabled}
              onChange={(e) => setForm({ ...form, pickupEnabled: e.target.checked })}
              className="rounded text-emerald-600"
            />
            Enable Store Pickup option
          </label>
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.onlinePaymentEnabled}
              onChange={(e) => setForm({ ...form, onlinePaymentEnabled: e.target.checked })}
              className="rounded text-emerald-600"
            />
            Allow optional UPI payment option (in addition to Cash on Delivery)
          </label>
        </div>

        {form.pickupEnabled && (
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="max-w-xs">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Store Pickup Preparation Time
              </label>
              <input
                type="text"
                value={form.pickupPrepTime}
                onChange={(e) => setForm({ ...form, pickupPrepTime: e.target.value })}
                placeholder="15–20 minutes"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            {form.pickupSlots.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-1.5">
                  Enabled Pickup Time Slots
                </p>
                <div className="flex flex-wrap gap-2">
                  {form.pickupSlots.map((slot, idx) => (
                    <label
                      key={slot.label}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={slot.enabled}
                        onChange={(e) => {
                          const updated = form.pickupSlots.map((s, i) =>
                            i === idx ? { ...s, enabled: e.target.checked } : s
                          );
                          setForm({ ...form, pickupSlots: updated });
                        }}
                      />
                      {slot.label}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {form.onlinePaymentEnabled && (
          <div className="max-w-sm">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shop UPI ID (Optional)
            </label>
            <input
              type="text"
              value={form.upiId}
              onChange={(e) => setForm({ ...form, upiId: e.target.value })}
              placeholder="maheshkirana@upi"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
        )}
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving Settings...' : 'Save All Settings'}
        </button>
      </div>
    </form>
  );
}


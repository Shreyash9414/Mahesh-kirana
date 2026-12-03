import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { User, Phone, MapPin, Save, CheckCircle2, ClipboardList } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { LANGUAGES } from '../i18n/translations.js';
import { apiFetch } from '../api/client.js';
import { formatIndianPhone } from '../utils/format.js';
import LocationPickerModal from '../components/LocationPickerModal.jsx';

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const { customerLocation, deliveryCheck } = useStore();
  const { lang, setLang } = useLanguage();
  const [name, setName] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState('');
  const [smsConsent, setSmsConsent] = useState(false);
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setFullAddress(user.savedAddress?.fullAddress || '');
      setLandmark(user.savedAddress?.landmark || '');
      setPincode(user.savedAddress?.pincode || '');
      setSmsConsent(Boolean(user.smsConsent));
    }
  }, [user]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      await apiFetch('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          smsConsent,
          savedAddress: { fullAddress, landmark, pincode },
          ...(customerLocation
            ? {
                savedLocation: {
                  latitude: customerLocation.latitude,
                  longitude: customerLocation.longitude,
                },
              }
            : {}),
        }),
      });
      await refreshUser();
      setMsg('Profile and saved delivery address updated successfully.');
    } catch (error) {
      setErr(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">My Profile &amp; Saved Address</h1>
          <p className="text-sm text-slate-500">
            Update your name and default delivery address for faster checkout
          </p>
        </div>
        <Link
          to="/orders"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
        >
          <ClipboardList className="w-4 h-4" />
          View My Orders
        </Link>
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

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Registered Mobile Number
          </label>
          <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-600">
            <Phone className="w-4 h-4 text-emerald-600" />
            <span>{formatIndianPhone(user?.phone)}</span>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Preferred Language
          </label>
          <div className="flex gap-2">
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLang(l.code)}
                className={`px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  lang === l.code
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                {l.fullName}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 text-sm">Saved Delivery Address</h2>
            <button
              type="button"
              onClick={() => setLocModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              {customerLocation ? 'Update Map Pin' : 'Set GPS / Map Pin'}
            </button>
          </div>

          {deliveryCheck && (
            <p className="text-xs text-slate-600">
              Pinned Location:{' '}
              <span className={deliveryCheck.eligible ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                {deliveryCheck.distanceKm !== null
                  ? `${deliveryCheck.distanceKm} km from store (${deliveryCheck.eligible ? 'Within delivery area' : 'Outside delivery area'})`
                  : deliveryCheck.message}
              </span>
            </p>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Complete Address
            </label>
            <textarea
              rows={2}
              value={fullAddress}
              onChange={(e) => setFullAddress(e.target.value)}
              placeholder="House / Flat No., Building, Street, Locality"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Landmark</label>
              <input
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="Near temple, park, etc."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pincode</label>
              <input
                type="text"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                placeholder="e.g. 400001"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-900">Promotional & Festival SMS Updates</p>
              <p className="text-xs text-slate-500">
                Only opted-in customers receive Diwali/Holi offers, discounts, and new stock SMS alerts.
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                smsConsent ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {smsConsent ? 'Opted In' : 'Opted Out'}
            </span>
          </div>
          <label className="flex items-start gap-2.5 pt-1 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={smsConsent}
              onChange={(e) => setSmsConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>
              Send me promotional SMS messages about festival offers, new products, and discounts from Mahesh Kirana and General Store.
            </span>
          </label>
          {smsConsent && (
            <button
              type="button"
              onClick={async () => {
                setSaving(true);
                setMsg('');
                setErr('');
                try {
                  await apiFetch('/api/auth/me', {
                    method: 'PATCH',
                    body: JSON.stringify({ smsConsent: false }),
                  });
                  setSmsConsent(false);
                  await refreshUser();
                  setMsg('You have been unsubscribed from promotional SMS messages.');
                } catch (error) {
                  setErr(error.message);
                } finally {
                  setSaving(false);
                }
              }}
              className="text-xs font-semibold text-red-600 hover:underline"
            >
              Unsubscribe immediately
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Profile & Address'}
        </button>
      </form>

      <LocationPickerModal isOpen={locModalOpen} onClose={() => setLocModalOpen(false)} />
    </div>
  );
}


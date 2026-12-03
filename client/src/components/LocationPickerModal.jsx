import { useEffect, useRef, useState } from 'react';
import { Crosshair, MapPin, Search, X, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import LeafletLocationMap from './LeafletLocationMap.jsx';
import { useStore } from '../context/StoreContext.jsx';
import { apiFetch } from '../api/client.js';

export default function LocationPickerModal({ isOpen, onClose }) {
  const {
    settings,
    customerLocation,
    setCustomerLocation,
    deliveryCheck,
    detectCurrentLocation,
    locationStatus,
    locationError,
  } = useStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [draftLoc, setDraftLoc] = useState(
    customerLocation || { latitude: null, longitude: null, label: '' }
  );
  const [checking, setChecking] = useState(false);

  // Client-side cache to avoid duplicate geocoding requests for the same address
  const queryCacheRef = useRef(new Map());

  useEffect(() => {
    if (customerLocation) {
      setDraftLoc(customerLocation);
    }
  }, [customerLocation]);

  if (!isOpen) return null;

  const handleUseGps = async () => {
    setSearchError('');
    const result = await detectCurrentLocation();
    if (result?.location) {
      setDraftLoc(result.location);
    }
  };

  const handleSearchAddress = async (e) => {
    e.preventDefault();
    const clean = searchQuery.trim();
    if (clean.length < 4) {
      setSearchError('Please enter at least 4 characters (street, locality, or pincode).');
      return;
    }

    const cacheKey = clean.toLowerCase();
    setSearchError('');

    if (queryCacheRef.current.has(cacheKey)) {
      const cached = queryCacheRef.current.get(cacheKey);
      if (cached.found) {
        const next = {
          latitude: cached.latitude,
          longitude: cached.longitude,
          label: cached.displayName,
        };
        setDraftLoc(next);
        await setCustomerLocation(next);
      } else {
        setSearchError(cached.message);
      }
      return;
    }

    setSearching(true);
    try {
      const res = await apiFetch('/api/settings/geocode', {
        method: 'POST',
        body: JSON.stringify({ address: clean }),
      });
      queryCacheRef.current.set(cacheKey, res);

      if (!res.found) {
        setSearchError(
          res.message ||
            'Location not found. Try adding your city/locality name or click directly on the map.'
        );
      } else {
        const next = {
          latitude: res.latitude,
          longitude: res.longitude,
          label: res.displayName,
        };
        setDraftLoc(next);
        setChecking(true);
        await setCustomerLocation(next);
        setChecking(false);
      }
    } catch (err) {
      setSearchError(
        err.message ||
          'Address lookup is temporarily unavailable. You can still use GPS or pin your location directly on the map.'
      );
    } finally {
      setSearching(false);
    }
  };

  const handleMapPick = async (lat, lng) => {
    setSearchError('');
    const next = {
      latitude: lat,
      longitude: lng,
      label: `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    };
    setDraftLoc(next);
    setChecking(true);
    await setCustomerLocation(next);
    setChecking(false);
  };

  const locating = locationStatus === 'detecting';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl max-w-xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-emerald-600" />
            <h2 className="text-lg font-bold text-slate-900">Set Your Delivery Location</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-slate-600">
            We deliver within{' '}
            <span className="font-semibold text-emerald-700">
              {settings?.deliveryRadiusKm || 3} km
            </span>{' '}
            of Mahesh Kirana and General Store. Share your GPS location or enter/pin your delivery address to check availability.
          </p>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleUseGps}
              disabled={locating}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              <Crosshair className="w-4 h-4" />
              {locating
                ? 'Detecting GPS...'
                : locationStatus === 'denied' || locationStatus === 'error'
                ? 'Retry Location Detection'
                : 'Use Current Location'}
            </button>

            <form onSubmit={handleSearchAddress} className="flex-1 flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Enter delivery address / locality..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {searching ? '...' : 'Find'}
              </button>
            </form>
          </div>

          {(searchError || locationError) && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {searchError || locationError}
            </div>
          )}

          <LeafletLocationMap
            selectedLat={draftLoc.latitude}
            selectedLng={draftLoc.longitude}
            onSelect={handleMapPick}
            shopLat={settings?.shopLocation?.latitude}
            shopLng={settings?.shopLocation?.longitude}
            radiusKm={settings?.deliveryRadiusKm}
            height="260px"
          />

          <p className="text-xs text-slate-500">
            Tip: Click anywhere on the map or drag the green pin to your exact doorstep.
          </p>

          {checking && (
            <div className="text-sm text-slate-500">Checking distance from store...</div>
          )}

          {deliveryCheck && !checking && (
            <div
              className={`p-3.5 rounded-xl border text-sm flex items-start gap-2.5 ${
                deliveryCheck.eligible
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {deliveryCheck.eligible ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-semibold">
                  {deliveryCheck.eligible
                    ? 'Great! Mahesh Kirana and General Store delivers to your location.'
                    : deliveryCheck.locationConfigured
                    ? `Sorry, Mahesh Kirana and General Store currently delivers only within ${deliveryCheck.allowedRadiusKm} km of our shop.`
                    : 'Shop location pending setup'}
                </p>
                {deliveryCheck.distanceKm !== null && (
                  <p className="mt-0.5 text-xs opacity-90">
                    Distance from shop: {deliveryCheck.distanceKm} km
                  </p>
                )}
                {deliveryCheck.eligible && deliveryCheck.estimatedDeliveryTime && (
                  <p className="mt-1 text-xs font-semibold text-emerald-800 inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    Estimated delivery: {deliveryCheck.estimatedDeliveryTime}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 cursor-pointer"
            >
              Confirm Location
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

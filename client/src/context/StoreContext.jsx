import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiFetch, getSseUrl } from '../api/client.js';

const StoreContext = createContext(null);
const LOCATION_STORAGE_KEY = 'mk_customer_location';

export function StoreProvider({ children }) {
  const [settings, setSettings] = useState(null);
  const [products, setProducts] = useState([]);
  const [loadingStore, setLoadingStore] = useState(true);

  const [customerLocation, setCustomerLocationState] = useState(() => {
    try {
      const raw = localStorage.getItem(LOCATION_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [deliveryCheck, setDeliveryCheck] = useState(null);
  const [locationStatus, setLocationStatus] = useState('idle'); // idle | detecting | granted | denied | error
  const [locationError, setLocationError] = useState('');
  const detectingRef = useRef(false);

  const fetchSettings = useCallback(async () => {
    try {
      const data = await apiFetch('/api/settings');
      setSettings(data.settings);
      return data.settings;
    } catch {
      return null;
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    try {
      const data = await apiFetch('/api/products');
      setProducts(data.products || []);
      return data.products || [];
    } catch {
      return [];
    }
  }, []);

  const verifyDeliveryLocation = useCallback(async (loc) => {
    if (!loc || typeof loc.latitude !== 'number' || typeof loc.longitude !== 'number') {
      setDeliveryCheck(null);
      return null;
    }
    try {
      const result = await apiFetch('/api/settings/check-delivery', {
        method: 'POST',
        body: JSON.stringify({
          latitude: loc.latitude,
          longitude: loc.longitude,
        }),
      });
      setDeliveryCheck(result);
      return result;
    } catch {
      return null;
    }
  }, []);

  const setCustomerLocation = useCallback(
    async (loc) => {
      setCustomerLocationState(loc);
      if (loc) {
        localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(loc));
        setLocationStatus('granted');
        setLocationError('');
        return verifyDeliveryLocation(loc);
      } else {
        localStorage.removeItem(LOCATION_STORAGE_KEY);
        setDeliveryCheck(null);
        return null;
      }
    },
    [verifyDeliveryLocation]
  );

  /**
   * One-shot device geolocation request (never continuously tracks).
   * If denied or unavailable, clears assumed eligibility and surfaces manual address option.
   */
  const detectCurrentLocation = useCallback(() => {
    if (detectingRef.current) return Promise.resolve(null);
    if (!navigator.geolocation) {
      setLocationStatus('error');
      setLocationError(
        'Geolocation is not supported by your browser. Please enter your delivery address manually or pin it on the map.'
      );
      return Promise.resolve(null);
    }

    detectingRef.current = true;
    setLocationStatus('detecting');
    setLocationError('');

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          detectingRef.current = false;
          const next = {
            latitude: Math.round(pos.coords.latitude * 1000000) / 1000000,
            longitude: Math.round(pos.coords.longitude * 1000000) / 1000000,
            label: 'Detected Device Location',
          };
          const checkResult = await setCustomerLocation(next);
          resolve({ location: next, deliveryCheck: checkResult });
        },
        (err) => {
          detectingRef.current = false;
          if (err?.code === 1) {
            setLocationStatus('denied');
            setLocationError(
              'Location permission was denied. You can enter your delivery address manually, pin it on the map, or retry location detection.'
            );
          } else {
            setLocationStatus('error');
            setLocationError(
              'Unable to determine your current location. Please enter your delivery address manually or retry.'
            );
          }
          // Do not assume customer is within delivery radius when location fails
          setCustomerLocationState(null);
          localStorage.removeItem(LOCATION_STORAGE_KEY);
          setDeliveryCheck(null);
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  }, [setCustomerLocation]);

  useEffect(() => {
    Promise.all([fetchSettings(), fetchProducts()]).finally(() => setLoadingStore(false));
  }, [fetchSettings, fetchProducts]);

  useEffect(() => {
    if (customerLocation) {
      verifyDeliveryLocation(customerLocation);
    }
  }, [settings?.shopLocation?.latitude, settings?.shopLocation?.longitude, settings?.deliveryRadiusKm]);

  // Real-time automatic sync via SSE whenever owner changes photo, price, stock, or store settings
  useEffect(() => {
    let source;
    try {
      source = new EventSource(getSseUrl());
      source.addEventListener('products_updated', () => {
        fetchProducts();
      });
      source.addEventListener('settings_updated', () => {
        fetchSettings();
      });
    } catch {
      // Fallback onFocus handles updates if EventSource fails
    }

    const onFocus = () => {
      fetchProducts();
      fetchSettings();
    };
    window.addEventListener('focus', onFocus);

    return () => {
      window.removeEventListener('focus', onFocus);
      if (source) source.close();
    };
  }, [fetchProducts, fetchSettings]);

  return (
    <StoreContext.Provider
      value={{
        settings,
        products,
        loadingStore,
        fetchSettings,
        fetchProducts,
        customerLocation,
        setCustomerLocation,
        deliveryCheck,
        verifyDeliveryLocation,
        detectCurrentLocation,
        locationStatus,
        locationError,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

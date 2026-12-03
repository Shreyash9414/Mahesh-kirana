import { GeocodeCache } from '../models/GeocodeCache.js';
import { calculateDistanceKm, roundDistanceKm } from './distance.js';

// In-memory caches & circuit-breaker cooldowns to prevent duplicate calls & 429 retry storms
const memoryGeocodeCache = new Map();
const inFlightGeocode = new Map();
const memoryRouteCache = new Map();
const providerCooldownUntil = new Map();

const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes cooldown after any HTTP 429

function isProviderCoolingDown(provider) {
  const until = providerCooldownUntil.get(provider) || 0;
  return Date.now() < until;
}

function triggerCooldown(provider, retryAfterHeader) {
  const seconds = Number(retryAfterHeader);
  const ms =
    Number.isFinite(seconds) && seconds > 0
      ? Math.min(seconds * 1000, 15 * 60 * 1000)
      : DEFAULT_COOLDOWN_MS;
  providerCooldownUntil.set(provider, Date.now() + ms);
}

export function resetMapServiceCachesForTest() {
  memoryGeocodeCache.clear();
  inFlightGeocode.clear();
  memoryRouteCache.clear();
  providerCooldownUntil.clear();
}

function normalizeAddressQuery(address) {
  return String(address || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function decodeGooglePolyline(encoded) {
  const points = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const dLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const dLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

async function geocodeViaGoogle(address) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey || isProviderCoolingDown('google_geocode')) return null;

  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
    address
  )}&region=in&key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url);
  if (res.status === 429) {
    triggerCooldown('google_geocode', res.headers.get('retry-after'));
    const err = new Error('Map geocoding rate limit reached. Please pin your location on the map.');
    err.statusCode = 429;
    throw err;
  }
  if (!res.ok) return null;

  const data = await res.json();
  if (data.status === 'OVER_QUERY_LIMIT') {
    triggerCooldown('google_geocode');
    const err = new Error('Map geocoding quota reached. Please pin your location on the map.');
    err.statusCode = 429;
    throw err;
  }
  if (data.status === 'ZERO_RESULTS' || !data.results?.length) {
    return { found: false, provider: 'google' };
  }
  const hit = data.results[0];
  return {
    found: true,
    latitude: Math.round(Number(hit.geometry.location.lat) * 1000000) / 1000000,
    longitude: Math.round(Number(hit.geometry.location.lng) * 1000000) / 1000000,
    displayName: hit.formatted_address || address,
    provider: 'google',
  };
}

async function geocodeViaOpenRouteService(address) {
  const apiKey = process.env.ORS_API_KEY;
  if (!apiKey || isProviderCoolingDown('ors_geocode')) return null;

  const url = `https://api.openrouteservice.org/geocode/search?api_key=${encodeURIComponent(
    apiKey
  )}&text=${encodeURIComponent(address)}&boundary.country=IN&size=1`;

  const res = await fetch(url);
  if (res.status === 429) {
    triggerCooldown('ors_geocode', res.headers.get('retry-after'));
    const err = new Error('Address lookup limit reached. Please use GPS or click on the map.');
    err.statusCode = 429;
    throw err;
  }
  if (!res.ok) return null;

  const data = await res.json();
  const feature = data?.features?.[0];
  if (!feature) return { found: false, provider: 'ors' };

  const [lng, lat] = feature.geometry.coordinates;
  return {
    found: true,
    latitude: Math.round(Number(lat) * 1000000) / 1000000,
    longitude: Math.round(Number(lng) * 1000000) / 1000000,
    displayName: feature.properties?.label || address,
    provider: 'ors',
  };
}

async function geocodeViaNominatimFallback(address) {
  if (isProviderCoolingDown('nominatim')) {
    const err = new Error(
      'Address search is temporarily busy. Please use GPS or click directly on the map.'
    );
    err.statusCode = 429;
    throw err;
  }

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(
    address
  )}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'MaheshKiranaStore/1.0 (local-delivery-validation)',
    },
  });

  if (res.status === 429) {
    // Never retry 429; enter cooldown immediately
    triggerCooldown('nominatim', res.headers.get('retry-after'));
    const err = new Error(
      'Address lookup service is temporarily rate-limited. Please use GPS or pin your location directly on the map.'
    );
    err.statusCode = 429;
    throw err;
  }
  if (!res.ok) return null;

  const hits = await res.json();
  if (!Array.isArray(hits) || hits.length === 0) {
    return { found: false, provider: 'nominatim' };
  }

  return {
    found: true,
    latitude: Math.round(Number(hits[0].lat) * 1000000) / 1000000,
    longitude: Math.round(Number(hits[0].lon) * 1000000) / 1000000,
    displayName: hits[0].display_name || address,
    provider: 'nominatim',
  };
}

/**
 * Resolves an address string to coordinates using memory + MongoDB cache first,
 * then configured production provider (Google Maps / OpenRouteService / Nominatim fallback).
 * Never retries HTTP 429 responses.
 */
export async function resolveAddressCoordinates(rawAddress) {
  const normalized = normalizeAddressQuery(rawAddress);
  if (normalized.length < 4) {
    const err = new Error('Please enter a complete street, locality, or pincode to validate.');
    err.statusCode = 400;
    throw err;
  }

  // 1. In-memory cache
  if (memoryGeocodeCache.has(normalized)) {
    return { ...memoryGeocodeCache.get(normalized), cached: true };
  }

  // 2. Persistent MongoDB cache
  const dbCached = await GeocodeCache.findOne({ normalizedQuery: normalized });
  if (dbCached) {
    const result = {
      found: dbCached.found,
      latitude: dbCached.latitude,
      longitude: dbCached.longitude,
      displayName: dbCached.displayName,
      provider: dbCached.provider,
    };
    memoryGeocodeCache.set(normalized, result);
    return { ...result, cached: true };
  }

  // 3. Deduplicate concurrent in-flight requests for the same address
  if (inFlightGeocode.has(normalized)) {
    return inFlightGeocode.get(normalized);
  }

  const lookupPromise = (async () => {
    try {
      let result = null;
      if (process.env.GOOGLE_MAPS_API_KEY) {
        result = await geocodeViaGoogle(rawAddress);
      } else if (process.env.ORS_API_KEY) {
        result = await geocodeViaOpenRouteService(rawAddress);
      } else {
        result = await geocodeViaNominatimFallback(rawAddress);
      }

      if (!result) {
        const err = new Error(
          'Address lookup service is temporarily unavailable. Please use GPS or pin your location on the map.'
        );
        err.statusCode = 502;
        throw err;
      }

      memoryGeocodeCache.set(normalized, result);
      await GeocodeCache.findOneAndUpdate(
        { normalizedQuery: normalized },
        {
          normalizedQuery: normalized,
          found: result.found,
          latitude: result.latitude ?? null,
          longitude: result.longitude ?? null,
          displayName: result.displayName || '',
          provider: result.provider || 'external',
        },
        { upsert: true, new: true }
      ).catch(() => {});

      return { ...result, cached: false };
    } finally {
      inFlightGeocode.delete(normalized);
    }
  })();

  inFlightGeocode.set(normalized, lookupPromise);
  return lookupPromise;
}

/**
 * Computes road route from Mahesh Kirana shop coordinates to customer's saved GPS coordinates.
 * Caches resolved routes and falls back to straight-line Haversine if routing provider is unavailable or rate-limited.
 */
export async function getRoadRouteBetweenPoints({ originLat, originLng, destLat, destLng }) {
  const cacheKey = `${originLat.toFixed(5)},${originLng.toFixed(5)}->${destLat.toFixed(
    5
  )},${destLng.toFixed(5)}`;

  if (memoryRouteCache.has(cacheKey)) {
    return { ...memoryRouteCache.get(cacheKey), cached: true };
  }

  const straightKm = roundDistanceKm(
    calculateDistanceKm(originLat, originLng, destLat, destLng)
  );
  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}&destination=${destLat},${destLng}&travelmode=driving`;

  const fallbackRoute = (warning = '') => ({
    origin: { latitude: originLat, longitude: originLng },
    destination: { latitude: destLat, longitude: destLng },
    distanceKm: straightKm,
    durationMinutes: Math.max(5, Math.round(straightKm * 4 + 3)),
    geometry: [
      [originLat, originLng],
      [destLat, destLng],
    ],
    provider: 'haversine_fallback',
    isFallback: true,
    warning,
    googleMapsUrl,
  });

  try {
    if (process.env.GOOGLE_MAPS_API_KEY && !isProviderCoolingDown('google_directions')) {
      const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${originLat},${originLng}&destination=${destLat},${destLng}&mode=driving&key=${encodeURIComponent(
        process.env.GOOGLE_MAPS_API_KEY
      )}`;
      const res = await fetch(url);
      if (res.status === 429) {
        triggerCooldown('google_directions', res.headers.get('retry-after'));
        return fallbackRoute('Directions provider temporarily rate-limited; showing direct route.');
      }
      if (res.ok) {
        const data = await res.json();
        const leg = data?.routes?.[0]?.legs?.[0];
        const poly = data?.routes?.[0]?.overview_polyline?.points;
        if (leg && poly) {
          const resolved = {
            origin: { latitude: originLat, longitude: originLng },
            destination: { latitude: destLat, longitude: destLng },
            distanceKm: roundDistanceKm(leg.distance.value / 1000),
            durationMinutes: Math.max(1, Math.round(leg.duration.value / 60)),
            geometry: decodeGooglePolyline(poly),
            provider: 'google_directions',
            isFallback: false,
            warning: '',
            googleMapsUrl,
          };
          memoryRouteCache.set(cacheKey, resolved);
          return resolved;
        }
      }
    }

    if (process.env.ORS_API_KEY && !isProviderCoolingDown('ors_directions')) {
      const url = `https://api.openrouteservice.org/v2/directions/driving-car?api_key=${encodeURIComponent(
        process.env.ORS_API_KEY
      )}&start=${originLng},${originLat}&end=${destLng},${destLat}`;
      const res = await fetch(url);
      if (res.status === 429) {
        triggerCooldown('ors_directions', res.headers.get('retry-after'));
        return fallbackRoute('Road routing temporarily rate-limited; showing direct route.');
      }
      if (res.ok) {
        const data = await res.json();
        const feat = data?.features?.[0];
        const summary = feat?.properties?.summary;
        const coords = feat?.geometry?.coordinates;
        if (summary && Array.isArray(coords)) {
          const resolved = {
            origin: { latitude: originLat, longitude: originLng },
            destination: { latitude: destLat, longitude: destLng },
            distanceKm: roundDistanceKm(summary.distance / 1000),
            durationMinutes: Math.max(1, Math.round(summary.duration / 60)),
            geometry: coords.map(([lng, lat]) => [lat, lng]),
            provider: 'openrouteservice',
            isFallback: false,
            warning: '',
            googleMapsUrl,
          };
          memoryRouteCache.set(cacheKey, resolved);
          return resolved;
        }
      }
    }

    if (!isProviderCoolingDown('osrm')) {
      const url = `https://router.project-osrm.org/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=full&geometries=geojson`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'MaheshKiranaStore/1.0' },
      });
      if (res.status === 429) {
        triggerCooldown('osrm', res.headers.get('retry-after'));
        return fallbackRoute('Public road router temporarily rate-limited; showing direct route.');
      }
      if (res.ok) {
        const data = await res.json();
        const route = data?.routes?.[0];
        if (route?.geometry?.coordinates) {
          const resolved = {
            origin: { latitude: originLat, longitude: originLng },
            destination: { latitude: destLat, longitude: destLng },
            distanceKm: roundDistanceKm(route.distance / 1000),
            durationMinutes: Math.max(1, Math.round(route.duration / 60)),
            geometry: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
            provider: 'osrm',
            isFallback: false,
            warning: '',
            googleMapsUrl,
          };
          memoryRouteCache.set(cacheKey, resolved);
          return resolved;
        }
      }
    }
  } catch {
    return fallbackRoute('Road routing service temporarily unavailable; showing direct route.');
  }

  return fallbackRoute('Using direct distance route; open Google Maps for turn-by-turn directions.');
}


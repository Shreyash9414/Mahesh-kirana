import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';

const DEFAULT_TILE_URL =
  import.meta.env.VITE_MAP_TILE_URL ||
  'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

const DEFAULT_TILE_ATTRIBUTION =
  import.meta.env.VITE_MAP_TILE_ATTRIBUTION ||
  '&copy; OpenStreetMap contributors &copy; CARTO';

const shopPinSvg = encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 36" width="28" height="40">
    <path d="M12 0C5.37 0 0 5.37 0 12c0 9 12 24 12 24s12-15 12-24C24 5.37 18.63 0 12 0z" fill="#0f172a"/>
    <circle cx="12" cy="12" r="5" fill="#34d399"/>
  </svg>
`);

const riderPinSvg = encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 36" width="28" height="40">
    <path d="M12 0C5.37 0 0 5.37 0 12c0 9 12 24 12 24s12-15 12-24C24 5.37 18.63 0 12 0z" fill="#0284c7"/>
    <circle cx="12" cy="12" r="5" fill="#ffffff"/>
  </svg>
`);

const shopIcon = L.icon({
  iconUrl: `data:image/svg+xml,${shopPinSvg}`,
  iconSize: [28, 40],
  iconAnchor: [14, 40],
});

const riderIcon = L.icon({
  iconUrl: `data:image/svg+xml,${riderPinSvg}`,
  iconSize: [28, 40],
  iconAnchor: [14, 40],
});

export default function DeliveryLiveMap({ shopLocation, deliveryRadiusKm = 3, personnel = [], height = '320px' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef([]);
  const [tileWarn, setTileWarn] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const hasShop =
      typeof shopLocation?.latitude === 'number' && typeof shopLocation?.longitude === 'number';
    const center = hasShop ? [shopLocation.latitude, shopLocation.longitude] : [20.5937, 78.9629];
    const map = L.map(containerRef.current).setView(center, hasShop ? 14 : 5);

    const tileLayer = L.tileLayer(DEFAULT_TILE_URL, {
      attribution: DEFAULT_TILE_ATTRIBUTION,
      maxZoom: 19,
      updateWhenIdle: true,
    });
    let errCount = 0;
    tileLayer.on('tileerror', () => {
      errCount += 1;
      setTileWarn(true);
      if (errCount >= 3 && mapRef.current) {
        mapRef.current.removeLayer(tileLayer);
      }
    });
    tileLayer.addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    layersRef.current.forEach((l) => l.remove());
    layersRef.current = [];

    const bounds = [];
    if (typeof shopLocation?.latitude === 'number' && typeof shopLocation?.longitude === 'number') {
      const shopPt = [shopLocation.latitude, shopLocation.longitude];
      bounds.push(shopPt);
      const shopMarker = L.marker(shopPt, { icon: shopIcon })
        .addTo(map)
        .bindPopup('<strong>Mahesh Kirana and General Store</strong>');
      layersRef.current.push(shopMarker);

      if (deliveryRadiusKm) {
        const circle = L.circle(shopPt, {
          radius: deliveryRadiusKm * 1000,
          color: '#059669',
          fillColor: '#10b981',
          fillOpacity: 0.09,
          weight: 1.5,
        }).addTo(map);
        layersRef.current.push(circle);
      }
    }

    for (const dp of personnel) {
      if (
        dp.locationSharingEnabled &&
        typeof dp.currentLocation?.latitude === 'number' &&
        typeof dp.currentLocation?.longitude === 'number'
      ) {
        const pt = [dp.currentLocation.latitude, dp.currentLocation.longitude];
        bounds.push(pt);
        const marker = L.marker(pt, { icon: riderIcon })
          .addTo(map)
          .bindPopup(
            `<strong>${dp.name}</strong><br/>${dp.vehicleType} • ${dp.availabilityStatus}<br/>Active Orders: ${dp.activeOrderCount || 0}`
          );
        layersRef.current.push(marker);
      }
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [32, 32] });
    }
  }, [shopLocation, deliveryRadiusKm, personnel]);

  return (
    <div className="space-y-1.5">
      {tileWarn && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
          Map tile server unavailable; markers still plot real GPS coordinates.
        </p>
      )}
      <div
        ref={containerRef}
        style={{ height }}
        className="w-full rounded-xl border border-slate-200 overflow-hidden z-0"
      />
    </div>
  );
}


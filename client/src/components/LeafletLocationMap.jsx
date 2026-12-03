import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';

const DEFAULT_TILE_URL =
  import.meta.env.VITE_MAP_TILE_URL ||
  'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

const DEFAULT_TILE_ATTRIBUTION =
  import.meta.env.VITE_MAP_TILE_ATTRIBUTION ||
  '&copy; OpenStreetMap contributors &copy; CARTO';

const markerSvg = encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 36" width="28" height="40">
    <path d="M12 0C5.37 0 0 5.37 0 12c0 9 12 24 12 24s12-15 12-24C24 5.37 18.63 0 12 0z" fill="#059669"/>
    <circle cx="12" cy="12" r="5" fill="#ffffff"/>
  </svg>
`);

const shopSvg = encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 36" width="28" height="40">
    <path d="M12 0C5.37 0 0 5.37 0 12c0 9 12 24 12 24s12-15 12-24C24 5.37 18.63 0 12 0z" fill="#0f172a"/>
    <circle cx="12" cy="12" r="5" fill="#34d399"/>
  </svg>
`);

const customerIcon = L.icon({
  iconUrl: `data:image/svg+xml,${markerSvg}`,
  iconSize: [28, 40],
  iconAnchor: [14, 40],
});

const shopIcon = L.icon({
  iconUrl: `data:image/svg+xml,${shopSvg}`,
  iconSize: [28, 40],
  iconAnchor: [14, 40],
});

/**
 * Interactive Leaflet map using a CDN tile provider (never public tile.openstreetmap.org).
 * Supports click/drag pin selection, store radius circle, road route polylines,
 * and automatic tile-error suppression without 429 retry loops.
 */
export default function LeafletLocationMap({
  selectedLat,
  selectedLng,
  onSelect,
  shopLat = null,
  shopLng = null,
  radiusKm = null,
  routeGeometry = null,
  readOnly = false,
  height = '280px',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const selectedMarkerRef = useRef(null);
  const shopMarkerRef = useRef(null);
  const circleRef = useRef(null);
  const routeLineRef = useRef(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const lastViewKeyRef = useRef('');

  const [tileWarning, setTileWarning] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const hasSelected = typeof selectedLat === 'number' && typeof selectedLng === 'number';
    const hasShop = typeof shopLat === 'number' && typeof shopLng === 'number';
    const initialCenter = hasSelected
      ? [selectedLat, selectedLng]
      : hasShop
      ? [shopLat, shopLng]
      : [20.5937, 78.9629];
    const initialZoom = hasSelected || hasShop ? 15 : 5;

    const map = L.map(containerRef.current).setView(initialCenter, initialZoom);
    const layer = L.tileLayer(DEFAULT_TILE_URL, {
      attribution: DEFAULT_TILE_ATTRIBUTION,
      maxZoom: 19,
      updateWhenIdle: true,
      keepBuffer: 2,
    });

    let errorCount = 0;
    layer.on('tileerror', () => {
      errorCount += 1;
      setTileWarning(true);
      // Stop requesting additional tiles on repeated failures (e.g. 429 / offline) to avoid retry storms
      if (errorCount >= 3 && tileLayerRef.current && mapRef.current) {
        mapRef.current.removeLayer(tileLayerRef.current);
        tileLayerRef.current = null;
      }
    });

    layer.addTo(map);
    tileLayerRef.current = layer;

    if (!readOnly) {
      map.on('click', (e) => {
        const lat = Math.round(e.latlng.lat * 1000000) / 1000000;
        const lng = Math.round(e.latlng.lng * 1000000) / 1000000;
        onSelectRef.current?.(lat, lng);
      });
    }

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      selectedMarkerRef.current = null;
      shopMarkerRef.current = null;
      circleRef.current = null;
      routeLineRef.current = null;
    };
  }, [readOnly]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (shopMarkerRef.current) {
      shopMarkerRef.current.remove();
      shopMarkerRef.current = null;
    }
    if (circleRef.current) {
      circleRef.current.remove();
      circleRef.current = null;
    }

    if (typeof shopLat === 'number' && typeof shopLng === 'number') {
      shopMarkerRef.current = L.marker([shopLat, shopLng], { icon: shopIcon })
        .addTo(map)
        .bindPopup('Mahesh Kirana and General Store');

      if (radiusKm) {
        circleRef.current = L.circle([shopLat, shopLng], {
          radius: radiusKm * 1000,
          color: '#059669',
          fillColor: '#10b981',
          fillOpacity: 0.12,
          weight: 2,
        }).addTo(map);
      }
    }
  }, [shopLat, shopLng, radiusKm]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (typeof selectedLat === 'number' && typeof selectedLng === 'number') {
      if (selectedMarkerRef.current) {
        selectedMarkerRef.current.setLatLng([selectedLat, selectedLng]);
      } else {
        const marker = L.marker([selectedLat, selectedLng], {
          icon: customerIcon,
          draggable: !readOnly,
        }).addTo(map);
        if (!readOnly) {
          marker.on('dragend', () => {
            const pos = marker.getLatLng();
            onSelectRef.current?.(
              Math.round(pos.lat * 1000000) / 1000000,
              Math.round(pos.lng * 1000000) / 1000000
            );
          });
        }
        selectedMarkerRef.current = marker;
      }

      const viewKey = `${selectedLat},${selectedLng}`;
      if (!routeGeometry && lastViewKeyRef.current !== viewKey) {
        lastViewKeyRef.current = viewKey;
        map.setView([selectedLat, selectedLng], Math.max(map.getZoom(), 15));
      }
    } else if (typeof shopLat === 'number' && typeof shopLng === 'number') {
      const shopKey = `shop:${shopLat},${shopLng}`;
      if (lastViewKeyRef.current !== shopKey) {
        lastViewKeyRef.current = shopKey;
        map.setView([shopLat, shopLng], 14);
      }
    }
  }, [selectedLat, selectedLng, shopLat, shopLng, readOnly, routeGeometry]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (routeLineRef.current) {
      routeLineRef.current.remove();
      routeLineRef.current = null;
    }

    if (Array.isArray(routeGeometry) && routeGeometry.length >= 2) {
      const line = L.polyline(routeGeometry, {
        color: '#059669',
        weight: 4,
        opacity: 0.9,
      }).addTo(map);
      routeLineRef.current = line;
      map.fitBounds(line.getBounds(), { padding: [32, 32] });
    }
  }, [routeGeometry]);

  return (
    <div className="space-y-2">
      {tileWarning && (
        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          Map background tiles are temporarily unavailable. GPS detection, pin markers, and distance calculations continue to work normally.
        </div>
      )}
      <div
        ref={containerRef}
        style={{ height }}
        className="w-full rounded-xl border border-slate-200 overflow-hidden z-0 bg-slate-100"
      />
    </div>
  );
}

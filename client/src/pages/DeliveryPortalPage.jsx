import { useCallback, useEffect, useState } from 'react';
import { Truck, MapPin, Check, X, Navigation, Phone, ShieldCheck } from 'lucide-react';
import { apiFetch, getSseUrl } from '../api/client.js';
import { formatINR, formatIndianPhone } from '../utils/format.js';
import { OrderStatusBadge } from '../components/StatusBadge.jsx';
import LeafletLocationMap from '../components/LeafletLocationMap.jsx';

export function DeliveryPortalPage() {
  const [profile, setProfile] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [routeData, setRouteData] = useState(null);
  const [routeOrder, setRouteOrder] = useState(null);

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [pRes, oRes] = await Promise.all([
        apiFetch('/api/delivery/my/profile'),
        apiFetch('/api/delivery/my/orders'),
      ]);
      setProfile(pRes.person);
      setOrders(oRes.orders || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const src = new EventSource(getSseUrl());
    src.addEventListener('delivery_updated', loadData);
    src.addEventListener('orders_updated', loadData);
    return () => src.close();
  }, [loadData]);

  const toggleLocationSharing = async () => {
    if (!profile) return;
    if (profile.locationSharingEnabled) {
      await apiFetch('/api/delivery/my/location', {
        method: 'PATCH',
        body: JSON.stringify({ locationSharingEnabled: false }),
      });
      await loadData();
      return;
    }

    if (!navigator.geolocation) {
      setError('Geolocation is not supported by this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await apiFetch('/api/delivery/my/location', {
            method: 'PATCH',
            body: JSON.stringify({
              locationSharingEnabled: true,
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
            }),
          });
          await loadData();
        } catch (err) {
          setError(err.message);
        }
      },
      () => {
        setError('Location permission denied. Live GPS tracking remains disabled.');
      }
    );
  };

  const respondAssignment = async (orderId, decision) => {
    const reason = decision === 'rejected' ? window.prompt('Reason for rejecting delivery?') || '' : '';
    await apiFetch(`/api/delivery/orders/${orderId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ decision, reason }),
    });
    await loadData();
  };

  const updateProgress = async (orderId, status) => {
    await apiFetch(`/api/delivery/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadData();
  };

  const openRoute = async (order) => {
    setRouteOrder(order);
    const res = await apiFetch(`/api/delivery/my/orders/${order._id}/route`);
    setRouteData(res.route);
  };

  if (loading) {
    return <div className="max-w-4xl mx-auto p-6 text-sm text-slate-500">Loading delivery portal...</div>;
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Truck className="w-6 h-6 text-emerald-600" />
            Delivery Partner Portal
          </h1>
          <p className="text-sm text-slate-500">
            {profile ? `${profile.name} • ${profile.vehicleType}` : 'Assigned deliveries and status updates'}
          </p>
        </div>

        {profile && (
          <button
            type="button"
            onClick={toggleLocationSharing}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border ${
              profile.locationSharingEnabled
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            {profile.locationSharingEnabled ? 'Live GPS Sharing ON (Click to Turn Off)' : 'Share Live GPS Location'}
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No deliveries are currently assigned to you.
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const da = order.deliveryAssignment || {};
            return (
              <div key={order._id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-slate-900">{order.orderNumber}</span>
                    <OrderStatusBadge status={order.status} />
                    <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 text-xs font-semibold">
                      Rider status: {da.status}
                    </span>
                  </div>
                  <span className="font-bold text-slate-900">{formatINR(order.totalAmount)} ({order.paymentMethod})</span>
                </div>

                <div className="text-xs text-slate-700 space-y-1">
                  <p className="font-bold text-sm text-slate-900">{order.customerName}</p>
                  <p className="flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    {formatIndianPhone(order.customerPhone)}
                  </p>
                  <p className="flex items-start gap-1">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                    {order.deliveryAddress?.fullAddress}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {da.status === 'assigned' && (
                    <>
                      <button
                        type="button"
                        onClick={() => respondAssignment(order._id, 'accepted')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                      >
                        <Check className="w-3.5 h-3.5" /> Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => respondAssignment(order._id, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 text-xs font-bold"
                      >
                        <X className="w-3.5 h-3.5" /> Reject
                      </button>
                    </>
                  )}
                  {da.status === 'accepted' && (
                    <button
                      type="button"
                      onClick={() => updateProgress(order._id, 'picked_up')}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold"
                    >
                      Mark Picked Up
                    </button>
                  )}
                  {da.status === 'picked_up' && (
                    <button
                      type="button"
                      onClick={() => updateProgress(order._id, 'out_for_delivery')}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                    >
                      Out for Delivery
                    </button>
                  )}
                  {da.status === 'out_for_delivery' && (
                    <button
                      type="button"
                      onClick={() => updateProgress(order._id, 'delivered')}
                      className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                    >
                      Mark Delivered
                    </button>
                  )}
                  {order.customerLocation?.latitude && (
                    <button
                      type="button"
                      onClick={() => openRoute(order)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                    >
                      <Navigation className="w-3.5 h-3.5 text-emerald-600" />
                      Route
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {routeOrder && routeData && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">Route to {routeOrder.customerName}</h2>
              <button type="button" onClick={() => setRouteOrder(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <LeafletLocationMap
              readOnly
              shopLat={routeData.origin.latitude}
              shopLng={routeData.origin.longitude}
              selectedLat={routeData.destination.latitude}
              selectedLng={routeData.destination.longitude}
              routeGeometry={routeData.geometry}
              height="260px"
            />
            <p className="text-xs text-slate-600">
              Distance: {routeData.distanceKm} km • Est. {routeData.durationMinutes} min
            </p>
          </div>
        </div>
      )}
    </div>
  );
}


import { useCallback, useEffect, useState } from 'react';
import {
  Search,
  Phone,
  MapPin,
  ExternalLink,
  Navigation,
  X,
  Truck,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch, getSseUrl } from '../../api/client.js';
import { useStore } from '../../context/StoreContext.jsx';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { formatINR, formatIndianPhone } from '../../utils/format.js';
import { OrderStatusBadge } from '../../components/StatusBadge.jsx';
import LeafletLocationMap from '../../components/LeafletLocationMap.jsx';

export default function AdminOrdersPage() {
  const { fetchProducts } = useStore();
  const { lastOrderUpdate, dismissOrderAlert } = useNotifications();
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState('');

  // Road route modal
  const [routeModalOrder, setRouteModalOrder] = useState(null);
  const [routeData, setRouteData] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');

  // Smart delivery assignment modal
  const [assignModalOrder, setAssignModalOrder] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [assignLoading, setAssignLoading] = useState(false);
  const [assignError, setAssignError] = useState('');

  const openRoadRoute = async (order) => {
    setRouteModalOrder(order);
    setRouteData(null);
    setRouteError('');
    setRouteLoading(true);
    try {
      const data = await apiFetch(`/api/orders/${order._id}/route`);
      setRouteData(data.route);
    } catch (err) {
      setRouteError(err.message);
    } finally {
      setRouteLoading(false);
    }
  };

  const openAssignModal = async (order) => {
    setAssignModalOrder(order);
    setSuggestions([]);
    setAssignError('');
    setAssignLoading(true);
    try {
      const data = await apiFetch(`/api/delivery/suggestions/${order._id}`);
      setSuggestions(data.suggestions || []);
    } catch (err) {
      setAssignError(err.message);
    } finally {
      setAssignLoading(false);
    }
  };

  const handleAssignRider = async (orderId, deliveryPersonId) => {
    setAssignError('');
    setAssignLoading(true);
    try {
      await apiFetch(`/api/delivery/assign/${orderId}`, {
        method: 'POST',
        body: JSON.stringify({ deliveryPersonId }),
      });
      setAssignModalOrder(null);
      await loadOrders();
    } catch (err) {
      setAssignError(err.message);
    } finally {
      setAssignLoading(false);
    }
  };

  const loadOrders = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const data = await apiFetch(`/api/orders?${params.toString()}`);
      setOrders(data.orders || []);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    loadOrders();
    const src = new EventSource(getSseUrl());
    src.addEventListener('orders_updated', loadOrders);
    src.addEventListener('delivery_updated', loadOrders);
    return () => src.close();
  }, [loadOrders]);

  useEffect(() => {
    if (lastOrderUpdate) {
      loadOrders();
    }
  }, [lastOrderUpdate, loadOrders]);

  const updateStatus = async (orderId, status, note = '') => {
    setUpdatingId(orderId);
    try {
      await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, note }),
      });
      dismissOrderAlert(orderId);
      await loadOrders();
      if (['rejected', 'cancelled'].includes(status)) {
        await fetchProducts();
      }
    } catch (err) {
      alert(err.message);
    } finally {
      setUpdatingId('');
    }
  };

  const renderNextActions = (order) => {
    const busy = updatingId === order._id;
    const isPickup = order.fulfillmentType === 'pickup';

    if (order.status === 'placed') {
      return (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => updateStatus(order._id, 'accepted', 'Order accepted by store')}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
          >
            Accept Order
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const reason = window.prompt('Reason for rejecting order (stock will be restored):');
              if (reason !== null) updateStatus(order._id, 'rejected', reason || 'Rejected by store');
            }}
            className="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
          >
            Reject
          </button>
        </>
      );
    }

    if (order.status === 'accepted') {
      return (
        <button
          type="button"
          disabled={busy}
          onClick={() => updateStatus(order._id, 'preparing', 'Packing groceries')}
          className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 cursor-pointer"
        >
          Mark Preparing
        </button>
      );
    }

    if (order.status === 'preparing') {
      const next = isPickup ? 'ready_for_pickup' : 'ready_for_delivery';
      return (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            updateStatus(order._id, next, isPickup ? 'Ready at counter' : 'Packed for delivery')
          }
          className="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 cursor-pointer"
        >
          {isPickup ? 'Ready for Pickup' : 'Ready for Delivery'}
        </button>
      );
    }

    if (order.status === 'ready_for_delivery') {
      return (
        <button
          type="button"
          disabled={busy}
          onClick={() => updateStatus(order._id, 'out_for_delivery', 'Delivery rider on the way')}
          className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
        >
          Out for Delivery
        </button>
      );
    }

    if (order.status === 'out_for_delivery' || order.status === 'ready_for_pickup') {
      return (
        <button
          type="button"
          disabled={busy}
          onClick={() => updateStatus(order._id, 'delivered', 'Order completed')}
          className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
        >
          Mark Delivered
        </button>
      );
    }

    return null;
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Orders &amp; Smart Delivery Assignment</h1>
        <p className="text-sm text-slate-500">
          Accept, pack, assign nearest available delivery riders, view routes, or cancel orders
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order #, customer name, or phone..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="placed">New (Placed)</option>
          <option value="accepted">Accepted</option>
          <option value="preparing">Preparing</option>
          <option value="ready_for_delivery">Ready for Delivery</option>
          <option value="ready_for_pickup">Ready for Pickup</option>
          <option value="out_for_delivery">Out for Delivery</option>
          <option value="delivered">Delivered</option>
          <option value="rejected">Rejected</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          No orders match your filter.
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const canCancel = !['delivered', 'cancelled', 'rejected'].includes(order.status);
            const canAssignDelivery =
              order.fulfillmentType === 'delivery' &&
              !['delivered', 'cancelled', 'rejected'].includes(order.status);
            const hasCoords =
              typeof order.customerLocation?.latitude === 'number' &&
              typeof order.customerLocation?.longitude === 'number';
            const da = order.deliveryAssignment;

            return (
              <div
                key={order._id}
                className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-900">{order.orderNumber}</span>
                      <OrderStatusBadge status={order.status} />
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold">
                        {order.fulfillmentType === 'pickup' ? 'Store Pickup' : 'Home Delivery'}
                      </span>
                      {da?.deliveryPersonName && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-xs font-semibold">
                          <Truck className="w-3 h-3" />
                          {da.deliveryPersonName} ({da.status.replace(/_/g, ' ')})
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {new Date(order.createdAt).toLocaleString('en-IN')} • {order.paymentMethod} (
                      {order.paymentStatus})
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {renderNextActions(order)}
                    {canAssignDelivery && (
                      <button
                        type="button"
                        onClick={() => openAssignModal(order)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sky-200 bg-sky-50 text-sky-800 text-xs font-semibold hover:bg-sky-100 cursor-pointer"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        {da?.deliveryPersonName ? 'Reassign Rider' : 'Smart Assign Rider'}
                      </button>
                    )}
                    {canCancel && order.status !== 'placed' && (
                      <button
                        type="button"
                        disabled={updatingId === order._id}
                        onClick={() => {
                          const reason = window.prompt('Reason for cancellation (restores stock):');
                          if (reason !== null) {
                            updateStatus(order._id, 'cancelled', reason || 'Cancelled by store');
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                      >
                        Cancel &amp; Restore Stock
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div className="space-y-1">
                    <p className="font-bold text-slate-900">{order.customerName}</p>
                    <p className="text-slate-600 flex items-center gap-1.5 text-xs">
                      <Phone className="w-3.5 h-3.5 text-emerald-600" />
                      <a href={`tel:+91${order.customerPhone}`} className="hover:underline">
                        {formatIndianPhone(order.customerPhone)}
                      </a>
                    </p>
                    {order.fulfillmentType === 'delivery' ? (
                      <div className="text-xs text-slate-700 flex items-start gap-1.5 pt-1">
                        <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <div>
                          <p>{order.deliveryAddress?.fullAddress}</p>
                          {order.deliveryAddress?.landmark && (
                            <p className="text-slate-500">Landmark: {order.deliveryAddress.landmark}</p>
                          )}
                          {order.distanceKm !== null && (
                            <p className="text-emerald-700 font-semibold">
                              Distance: {order.distanceKm} km
                              {da?.estimatedMinutes ? ` • Est. ${da.estimatedMinutes} mins` : ''}
                            </p>
                          )}
                          {hasCoords && (
                            <button
                              type="button"
                              onClick={() => openRoadRoute(order)}
                              className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline mt-1 cursor-pointer"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              View Delivery Road Route
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 pt-1">
                        Customer will collect from Mahesh Kirana counter.
                      </p>
                    )}
                    {da?.rejectionReason && da.status === 'rejected' && (
                      <p className="text-xs text-rose-700 bg-rose-50 px-2.5 py-1 rounded-lg mt-1">
                        Rider rejected assignment: {da.rejectionReason}
                      </p>
                    )}
                    {order.notes && (
                      <p className="text-xs text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg mt-1">
                        Note: {order.notes}
                      </p>
                    )}
                  </div>

                  <div className="bg-slate-50 rounded-xl p-3 space-y-1.5">
                    {order.items.map((item, idx) => (
                      <div key={idx} className="flex justify-between text-xs">
                        <span className="text-slate-700">
                          {item.name} ({item.unit}) × {item.quantity}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {formatINR(item.lineTotal)}
                        </span>
                      </div>
                    ))}
                    <div className="border-t border-slate-200 pt-1.5 mt-1.5 flex justify-between text-xs text-slate-600">
                      <span>Delivery Fee</span>
                      <span>{order.deliveryFee === 0 ? 'FREE' : formatINR(order.deliveryFee)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-extrabold text-slate-900">
                      <span>Total</span>
                      <span>{formatINR(order.totalAmount)}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Smart Delivery Assignment Modal */}
      {assignModalOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-slate-900">
                  Smart Delivery Assignment • {assignModalOrder.orderNumber}
                </h2>
                <p className="text-xs text-slate-500">
                  Ranked by distance, availability, active workload &amp; estimated travel time
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3 max-h-[70vh] overflow-y-auto">
              {assignError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {assignError}
                </div>
              )}

              {assignLoading ? (
                <p className="text-sm text-slate-500 py-4 text-center">Finding nearest available riders...</p>
              ) : suggestions.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">
                  No delivery personnel registered yet. Add riders in the Delivery Personnel tab.
                </p>
              ) : (
                suggestions.map((s) => (
                  <div
                    key={s._id}
                    className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
                      s.recommended
                        ? 'border-emerald-300 bg-emerald-50/70'
                        : s.eligible
                        ? 'border-slate-200 bg-white'
                        : 'border-slate-200 bg-slate-50 opacity-60'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">{s.name}</span>
                        {s.recommended && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                            <Sparkles className="w-3 h-3" />
                            Recommended
                          </span>
                        )}
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          {s.availabilityStatus}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {s.vehicleType} • {formatIndianPhone(s.phone)} • Load: {s.activeOrderCount}/{s.maxActiveOrders}
                      </p>
                      <p className="text-xs font-medium text-emerald-700">
                        {s.distanceKm !== null ? `${s.distanceKm} km away • ` : ''}
                        Est. {s.estimatedMinutes} mins delivery
                        {!s.locationSharingEnabled ? ' (Shop-based ETA; GPS sharing off)' : ' (Live GPS)'}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!s.eligible || assignLoading}
                      onClick={() => handleAssignRider(assignModalOrder._id, s._id)}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-600 shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {s.eligible ? 'Assign' : 'Unavailable'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Road Route Modal */}
      {routeModalOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-xl w-full border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-slate-900">
                  Delivery Route • {routeModalOrder.orderNumber}
                </h2>
                <p className="text-xs text-slate-500">
                  Mahesh Kirana Store &rarr; {routeModalOrder.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRouteModalOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {routeLoading ? (
                <div className="h-64 rounded-xl bg-slate-100 animate-pulse" />
              ) : routeError ? (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
                  {routeError}
                </div>
              ) : routeData ? (
                <>
                  {routeData.warning && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                      {routeData.warning}
                    </div>
                  )}

                  <LeafletLocationMap
                    readOnly
                    shopLat={routeData.origin.latitude}
                    shopLng={routeData.origin.longitude}
                    selectedLat={routeData.destination.latitude}
                    selectedLng={routeData.destination.longitude}
                    routeGeometry={routeData.geometry}
                    height="280px"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 rounded-xl p-3 border border-slate-200 text-xs">
                    <div>
                      <p className="font-bold text-slate-900">
                        Road Distance: {routeData.distanceKm} km • Est. {routeData.durationMinutes} min
                      </p>
                      <p className="text-slate-500">
                        {routeModalOrder.deliveryAddress?.fullAddress}
                      </p>
                    </div>
                    <a
                      href={routeData.googleMapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700"
                    >
                      Navigate in Google Maps
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

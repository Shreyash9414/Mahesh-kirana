import { useCallback, useEffect, useState } from 'react';
import { Store, CheckCircle2 } from 'lucide-react';
import { apiFetch, getSseUrl } from '../../api/client.js';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { formatINR, formatIndianPhone } from '../../utils/format.js';
import { OrderStatusBadge } from '../../components/StatusBadge.jsx';

export default function AdminPickupPage() {
  const { lastOrderUpdate } = useNotifications();
  const [orders, setOrders] = useState([]);
  const [codeInputs, setCodeInputs] = useState({});
  const [loading, setLoading] = useState(true);

  const loadPickups = useCallback(async () => {
    try {
      const data = await apiFetch('/api/orders?fulfillmentType=pickup');
      setOrders(data.orders || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPickups();
    const src = new EventSource(getSseUrl());
    src.addEventListener('orders_updated', loadPickups);
    return () => src.close();
  }, [loadPickups, lastOrderUpdate]);

  const updateStatus = async (orderId, status, note) => {
    await apiFetch(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    });
    await loadPickups();
  };

  const handleVerifyPickup = async (order) => {
    const code = codeInputs[order._id] || '';
    try {
      await apiFetch(`/api/orders/${order._id}/verify-pickup`, {
        method: 'POST',
        body: JSON.stringify({ pickupCode: code }),
      });
      await loadPickups();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Store Pickup Management</h1>
        <p className="text-sm text-slate-500">
          Confirm, pack, mark ready, and verify customer pickup codes before handing over orders
        </p>
      </div>

      {loading ? (
        <div className="h-32 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          <Store className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          No store pickup orders yet.
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div
              key={order._id}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-slate-900">{order.orderNumber}</span>
                    <OrderStatusBadge status={order.status} />
                    {order.pickupCode && (
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 text-xs font-extrabold">
                        Code: {order.pickupCode}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {order.customerName} ({formatIndianPhone(order.customerPhone)}) •{' '}
                    {order.pickupSlot ? `Slot: ${order.pickupSlot}` : 'Anytime today'} •{' '}
                    <strong>{formatINR(order.totalAmount)}</strong>
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Items: {order.items.map((i) => `${i.name} (${i.unit}) × ${i.quantity}`).join(', ')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {order.status === 'placed' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(order._id, 'accepted', 'Confirmed for store pickup')}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Confirm Pickup
                    </button>
                  )}
                  {order.status === 'accepted' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(order._id, 'preparing', 'Preparing pickup bag')}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Mark Preparing
                    </button>
                  )}
                  {order.status === 'preparing' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(order._id, 'ready_for_pickup', 'Ready at store counter')}
                      className="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Ready for Pickup
                    </button>
                  )}
                </div>
              </div>

              {order.status === 'ready_for_pickup' && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <input
                    type="text"
                    value={codeInputs[order._id] || ''}
                    onChange={(e) =>
                      setCodeInputs((prev) => ({ ...prev, [order._id]: e.target.value }))
                    }
                    placeholder="Enter customer pickup code (e.g. PK-1234)"
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs w-64"
                  />
                  <button
                    type="button"
                    onClick={() => handleVerifyPickup(order)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verify Code &amp; Mark Collected
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


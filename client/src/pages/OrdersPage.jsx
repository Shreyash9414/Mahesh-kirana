import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, ChevronRight, BellRing, Bell } from 'lucide-react';
import { apiFetch, getSseUrl } from '../api/client.js';
import { useNotifications } from '../context/NotificationContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatINR } from '../utils/format.js';
import { OrderStatusBadge } from '../components/StatusBadge.jsx';

export default function OrdersPage() {
  const { t } = useLanguage();
  const {
    notifications,
    unreadCount,
    markRead,
    markAllRead,
    lastOrderUpdate,
    pushSupported,
    pushPermission,
    enableBrowserNotifications,
  } = useNotifications();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pushMsg, setPushMsg] = useState('');

  const loadOrders = useCallback(async () => {
    try {
      const data = await apiFetch('/api/orders/my');
      setOrders(data.orders || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
    const src = new EventSource(getSseUrl());
    src.addEventListener('orders_updated', loadOrders);
    return () => src.close();
  }, [loadOrders]);

  useEffect(() => {
    if (lastOrderUpdate) {
      loadOrders();
    }
  }, [lastOrderUpdate, loadOrders]);

  const handleEnablePush = async () => {
    const res = await enableBrowserNotifications();
    if (res.ok) {
      setPushMsg('Browser notifications enabled for your order updates.');
    } else if (res.reason === 'denied') {
      setPushMsg('Notification permission was blocked in browser settings.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{t.myOrders}</h1>
          <p className="text-sm text-slate-500">{t.ordersSubtitle}</p>
        </div>
        {orders.length > 0 && pushSupported && pushPermission !== 'granted' && (
          <button
            type="button"
            onClick={handleEnablePush}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
          >
            <BellRing className="w-4 h-4" />
            Enable Browser Order Alerts
          </button>
        )}
      </div>

      {pushMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
          {pushMsg}
        </div>
      )}

      {/* In-Website Notification Feed */}
      {notifications.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-emerald-600" />
              <h2 className="font-bold text-slate-900 text-sm">
                Recent Order Notifications {unreadCount > 0 ? `(${unreadCount} new)` : ''}
              </h2>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                Mark all as read
              </button>
            )}
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {notifications.slice(0, 8).map((n) => (
              <Link
                key={n._id}
                to={`/orders/${n.order}`}
                onClick={() => !n.isRead && markRead(n._id)}
                className={`block p-3 rounded-xl border text-xs transition ${
                  n.isRead
                    ? 'bg-slate-50 border-slate-100 text-slate-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">{n.title}</span>
                  <span className="text-[11px] opacity-70">
                    {new Date(n.createdAt).toLocaleString('en-IN')}
                  </span>
                </div>
                <p className="mt-0.5">{n.message}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3">
          <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="font-semibold text-slate-900">{t.noOrdersYet}</p>
          <Link
            to="/"
            className="inline-flex px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
          >
            {t.startShopping}
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const latestHistory = order.statusHistory?.[order.statusHistory.length - 1];
            return (
              <Link
                key={order._id}
                to={`/orders/${order._id}`}
                className="block bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 hover:border-emerald-300 hover:shadow-xs transition space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{order.orderNumber}</span>
                      <OrderStatusBadge status={order.status} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {new Date(order.createdAt).toLocaleString('en-IN')} •{' '}
                      {order.fulfillmentType === 'pickup' ? 'Store Pickup' : 'Home Delivery'}
                      {order.estimatedDeliveryTime &&
                      !['delivered', 'cancelled', 'rejected'].includes(order.status)
                        ? ` • ETA: ${order.estimatedDeliveryTime}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="font-extrabold text-slate-900">{formatINR(order.totalAmount)}</p>
                      <p className="text-xs text-slate-500">{order.paymentMethod}</p>
                    </div>
                    <ChevronRight className="w-5 h-5 text-slate-400" />
                  </div>
                </div>

                <div className="text-xs text-slate-700 bg-slate-50 rounded-xl px-3 py-2 space-y-1">
                  <p className="font-medium truncate">
                    Items: {order.items.map((i) => `${i.name} (${i.unit}) × ${i.quantity}`).join(', ')}
                  </p>
                  <p className="text-slate-500 truncate">
                    {order.fulfillmentType === 'pickup'
                      ? 'Pickup from Mahesh Kirana and General Store'
                      : `Address: ${order.deliveryAddress?.fullAddress || 'Not specified'}`}
                  </p>
                  {latestHistory && (
                    <p className="text-emerald-800 font-medium">
                      Latest update: {latestHistory.note}
                    </p>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

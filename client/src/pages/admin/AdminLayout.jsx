import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  Store,
  ShoppingBag,
  History,
  Settings,
  ExternalLink,
  BellRing,
  Volume2,
  VolumeX,
  Check,
  X,
  MessageCircle,
  Mic,
  Repeat,
  Languages,
  BookOpen,
  QrCode,
  MessageSquareText,
  CalendarClock,
  Truck,
  BarChart3,
  Sparkles,
  Building2,
  ClipboardList,
  FileSpreadsheet,
} from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { useStore } from '../../context/StoreContext.jsx';
import { apiFetch } from '../../api/client.js';
import { formatINR } from '../../utils/format.js';

const NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/products', label: 'Inventory Management', icon: Package },
  { to: '/admin/expiry', label: 'Expiry Management', icon: CalendarClock },
  { to: '/admin/orders', label: 'Orders and Delivery', icon: ShoppingBag },
  { to: '/admin/delivery-personnel', label: 'Delivery Personnel', icon: Truck },
  { to: '/admin/analytics', label: 'Sales Analytics', icon: BarChart3 },
  { to: '/admin/insights', label: 'Customer Insights', icon: Sparkles },
  { to: '/admin/suppliers', label: 'Supplier Management', icon: Building2 },
  { to: '/admin/purchase-orders', label: 'Purchase Orders', icon: ClipboardList },
  { to: '/admin/reports', label: 'Reports and Exports', icon: FileSpreadsheet },
  { to: '/admin/whatsapp', label: 'WhatsApp Orders', icon: MessageCircle },
  { to: '/admin/pickup', label: 'Store Pickup', icon: QrCode },
  { to: '/admin/physical-sale', label: 'Physical Shop Sale', icon: Store },
  { to: '/admin/udhaar', label: 'Udhaar Ledger', icon: BookOpen },
  { to: '/admin/reminders', label: 'Repeat Reminders', icon: Repeat },
  { to: '/admin/translations', label: 'Product Translations', icon: Languages },
  { to: '/admin/voice', label: 'Voice Analytics', icon: Mic },
  { to: '/admin/history', label: 'Inventory History', icon: History },
  { to: '/admin/messages', label: 'Customer Messages', icon: MessageSquareText },
  { to: '/admin/settings', label: 'Location & Settings', icon: Settings },
];

export default function AdminLayout() {
  const {
    newOrderAlerts,
    dismissOrderAlert,
    soundEnabled,
    setSoundEnabled,
    pushSupported,
    pushPermission,
    enableBrowserNotifications,
  } = useNotifications();
  const { fetchProducts } = useStore();
  const [busyOrderId, setBusyOrderId] = useState('');

  const handleQuickOrderAction = async (orderId, status) => {
    setBusyOrderId(orderId);
    try {
      let note = 'Order accepted by shop';
      if (status === 'rejected') {
        const reason = window.prompt('Reason for rejecting order (optional):');
        if (reason === null) {
          setBusyOrderId('');
          return;
        }
        note = reason || 'Rejected by store';
      }
      await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, note }),
      });
      dismissOrderAlert(orderId);
      if (status === 'rejected') {
        await fetchProducts();
      }
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyOrderId('');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Sidebar / Mobile Horizontal Tabs */}
        <aside className="lg:w-64 shrink-0">
          <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-1">
            <div className="px-3 py-2 border-b border-slate-100 mb-2 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Owner Panel
                </p>
                <p className="text-sm font-bold text-slate-900">Mahesh Kirana Store</p>
              </div>
              <button
                type="button"
                onClick={() => setSoundEnabled(!soundEnabled)}
                className={`p-2 rounded-xl border text-xs cursor-pointer ${
                  soundEnabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-slate-50 text-slate-400'
                }`}
                title={soundEnabled ? 'Order sound ON (click to mute)' : 'Order sound OFF'}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>

            <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
              {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap transition ${
                      isActive
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-emerald-50 hover:text-emerald-800'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {label}
                </NavLink>
              ))}
            </nav>

            {pushSupported && pushPermission !== 'granted' && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={enableBrowserNotifications}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  Enable Desktop/Mobile Alerts
                </button>
              </div>
            )}

            <div className="hidden lg:block pt-3 mt-3 border-t border-slate-100">
              <Link
                to="/"
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                View Live Customer Store
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </aside>

        {/* Main Panel */}
        <main className="flex-1 min-w-0 space-y-5">
          {/* Instant Incoming New Order Notifications */}
          {newOrderAlerts.length > 0 && (
            <div className="space-y-3">
              {newOrderAlerts.map((order) => (
                <div
                  key={order._id}
                  className="rounded-2xl bg-emerald-900 text-white p-4 sm:p-5 shadow-lg border border-emerald-700 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <BellRing className="w-5 h-5 text-emerald-300 animate-bounce" />
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                        New Online Order Received
                      </span>
                    </div>
                    <p className="text-base font-extrabold">
                      {order.orderNumber} • {order.customerName} • {formatINR(order.totalAmount)}
                    </p>
                    <p className="text-xs text-emerald-100">
                      {order.items.map((i) => `${i.name} (${i.unit}) × ${i.quantity}`).join(', ')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyOrderId === order._id}
                      onClick={() => handleQuickOrderAction(order._id, 'accepted')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      Accept Order
                    </button>
                    <button
                      type="button"
                      disabled={busyOrderId === order._id}
                      onClick={() => handleQuickOrderAction(order._id, 'rejected')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => dismissOrderAlert(order._id)}
                      className="p-2 rounded-xl text-emerald-200 hover:text-white hover:bg-emerald-800 cursor-pointer"
                      aria-label="Dismiss"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <Outlet />
        </main>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  Boxes,
  AlertTriangle,
  IndianRupee,
  ShoppingBag,
  MapPin,
  ArrowRight,
  Clock,
  Lock,
} from 'lucide-react';
import { apiFetch, getSseUrl } from '../../api/client.js';
import { useStore } from '../../context/StoreContext.jsx';
import { formatINR } from '../../utils/format.js';

export default function AdminOverviewPage() {
  const { settings } = useStore();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadSummary = useCallback(async () => {
    try {
      const data = await apiFetch('/api/inventory/summary');
      setSummary(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
    const src = new EventSource(getSseUrl());
    src.addEventListener('products_updated', loadSummary);
    src.addEventListener('orders_updated', loadSummary);
    return () => src.close();
  }, [loadSummary]);

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ))}
      </div>
    );
  }

  const inv = summary?.inventory || {};
  const ord = summary?.orders || {};
  const weekly = summary?.weeklyReport || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Dashboard Overview</h1>
          <p className="text-sm text-slate-500">
            Real-time stock, reserved quantities, expiry alerts, online orders, and counter sales
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/analytics"
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Sales Analytics
          </Link>
          <Link
            to="/admin/purchase-orders"
            className="px-3.5 py-2 rounded-xl bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            Purchase Orders
          </Link>
        </div>
      </div>

      {settings && !settings.isLocationConfigured && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <MapPin className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-amber-950 text-sm">
                Action Required: Set Your Shop&apos;s Actual Location
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                Home delivery radius verification (2 km / 3 km) requires your shop&apos;s latitude and longitude.
              </p>
            </div>
          </div>
          <Link
            to="/admin/settings"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 text-white text-xs font-bold hover:bg-amber-800 shrink-0"
          >
            Set Shop Location
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Total Products</span>
            <Package className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">{inv.totalProducts || 0}</p>
          <p className="text-xs text-slate-500">{inv.outOfStockCount || 0} out of stock</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Available / Reserved</span>
            <Boxes className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">
            {inv.totalStockUnits || 0}
            <span className="text-xs font-semibold text-slate-500 ml-1.5">
              ({inv.totalReservedUnits || 0} resv)
            </span>
          </p>
          <p className="text-xs text-amber-700 font-medium">{inv.lowStockCount || 0} low stock items</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Expiry Watch (7d)</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">{inv.nearExpiryCount || 0}</p>
          <p className="text-xs text-rose-700 font-medium flex items-center gap-1">
            <Lock className="w-3 h-3" />
            {inv.expiredBatchCount || 0} expired batch(es) blocked
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Today&apos;s Online Orders</span>
            <ShoppingBag className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">{ord.todayOnlineOrdersCount || 0}</p>
          <p className="text-xs text-emerald-700 font-semibold">
            {ord.pendingOrdersCount || 0} active orders pending
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Today&apos;s Total Sales</span>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">
            {formatINR(ord.todayCombinedRevenue || 0)}
          </p>
          <p className="text-xs text-slate-500">
            Online {formatINR(ord.todayOnlineRevenue || 0)} • Shop{' '}
            {formatINR(ord.todayPhysicalRevenue || 0)}
          </p>
        </div>
      </div>

      {/* Low Stock Products */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-600" />
            <h2 className="font-bold text-slate-900">Low Stock &amp; Out of Stock Alerts</h2>
          </div>
          <Link to="/admin/products" className="text-xs font-semibold text-emerald-700 hover:underline">
            Manage Inventory &rarr;
          </Link>
        </div>

        {[...(inv.outOfStockProducts || []), ...(inv.lowStockProducts || [])].length === 0 ? (
          <p className="text-sm text-slate-500">All products are well stocked.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2 pr-4">Product</th>
                  <th className="py-2 pr-4">SKU</th>
                  <th className="py-2 pr-4">Category</th>
                  <th className="py-2 pr-4">Available</th>
                  <th className="py-2 pr-4">Reserved</th>
                  <th className="py-2 pr-4">Threshold</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...(inv.outOfStockProducts || []), ...(inv.lowStockProducts || [])]
                  .slice(0, 10)
                  .map((p) => (
                    <tr key={p._id}>
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">{p.name}</td>
                      <td className="py-2.5 pr-4 text-xs text-slate-500">{p.sku || '-'}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{p.category}</td>
                      <td className="py-2.5 pr-4 font-bold">{p.stock} {p.unit}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{p.reservedStock || 0}</td>
                      <td className="py-2.5 pr-4 text-slate-500">{p.lowStockThreshold ?? 5}</td>
                      <td className="py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                            p.stock <= 0 || !p.isAvailable
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {p.stockStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 7-Day Sales Report */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-slate-900">Last 7 Days Sales Report</h2>
          <Link to="/admin/analytics" className="text-xs font-semibold text-emerald-700 hover:underline">
            Full Analytics &rarr;
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2 pr-4">Date</th>
                <th className="py-2 pr-4">Online Orders</th>
                <th className="py-2 pr-4">Online Sales</th>
                <th className="py-2 pr-4">Physical Sales</th>
                <th className="py-2 pr-4">Shop Counter</th>
                <th className="py-2">Total Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {weekly.map((row) => (
                <tr key={row.date}>
                  <td className="py-2.5 pr-4 font-medium text-slate-800">{row.date}</td>
                  <td className="py-2.5 pr-4">{row.onlineOrders}</td>
                  <td className="py-2.5 pr-4">{formatINR(row.onlineRevenue)}</td>
                  <td className="py-2.5 pr-4">{row.physicalSales}</td>
                  <td className="py-2.5 pr-4">{formatINR(row.physicalRevenue)}</td>
                  <td className="py-2.5 font-bold text-emerald-700">
                    {formatINR(row.totalRevenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

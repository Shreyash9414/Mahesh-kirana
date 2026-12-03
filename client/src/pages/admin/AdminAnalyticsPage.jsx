import { useCallback, useEffect, useState } from 'react';
import {
  IndianRupee,
  TrendingUp,
  ShoppingBag,
  Users,
  Download,
  FileText,
  XCircle,
  BarChart3,
} from 'lucide-react';
import { apiFetch } from '../../api/client.js';
import { CATEGORIES, formatINR } from '../../utils/format.js';
import { downloadAuthExport } from '../../utils/exportDownload.js';

export function AdminAnalyticsPage() {
  const [range, setRange] = useState('30d');
  const [trendDays, setTrendDays] = useState('30');
  const [category, setCategory] = useState('All');
  const [paymentMethod, setPaymentMethod] = useState('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [exportErr, setExportErr] = useState('');

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        range,
        trendDays,
        category,
        paymentMethod,
      });
      if (range === 'custom' && startDate) params.set('startDate', startDate);
      if (range === 'custom' && endDate) params.set('endDate', endDate);
      const res = await apiFetch(`/api/analytics/sales?${params.toString()}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [range, trendDays, category, paymentMethod, startDate, endDate]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleExport = async (format) => {
    setExportErr('');
    try {
      await downloadAuthExport({
        type: 'sales',
        format,
        range,
        startDate,
        endDate,
        category,
        paymentMethod,
      });
    } catch (err) {
      setExportErr(err.message);
    }
  };

  const kpis = data?.kpis || {};
  const trends = data?.salesTrends || [];
  const maxTrendRev = Math.max(1, ...trends.map((t) => t.revenue || 0));
  const bestProducts = data?.bestSellingProducts || [];
  const bestCategories = data?.bestPerformingCategories || [];
  const maxCatRev = Math.max(1, ...bestCategories.map((c) => c.revenue || 0));
  const paymentMethods = data?.revenueByPaymentMethod || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Sales Analytics Dashboard</h1>
          <p className="text-sm text-slate-500">
            Real revenue from completed/paid orders and counter sales (cancelled orders excluded)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {exportErr && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {exportErr}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date Range</label>
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
          >
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
            <option value="month">This Month</option>
            <option value="custom">Custom Range</option>
          </select>
        </div>

        {range === 'custom' && (
          <>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </>
        )}

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
          >
            <option value="All">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Payment Method</label>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
          >
            <option value="All">All Methods</option>
            <option value="COD">COD</option>
            <option value="UPI">UPI</option>
            <option value="Cash">Cash (POS)</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* Summary KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
              <div className="flex justify-between text-xs font-semibold text-slate-500">
                <span>Sales Today / Orders</span>
                <IndianRupee className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900">
                {formatINR(kpis.totalSalesToday || 0)}
              </p>
              <p className="text-xs text-slate-500">{kpis.totalOrdersToday || 0} orders today</p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
              <div className="flex justify-between text-xs font-semibold text-slate-500">
                <span>Revenue This Month</span>
                <ShoppingBag className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900">
                {formatINR(kpis.totalRevenueThisMonth || 0)}
              </p>
              <p className="text-xs text-slate-500">
                Period total: {formatINR(kpis.rangeRevenue || 0)} ({kpis.completedOrdersCount || 0} paid/completed)
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
              <div className="flex justify-between text-xs font-semibold text-slate-500">
                <span>Profit &amp; Margin</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-extrabold text-emerald-700">
                {formatINR(kpis.totalProfit || 0)}
              </p>
              <p className="text-xs text-slate-500">
                Margin: {kpis.profitMarginPct || 0}% • AOV: {formatINR(kpis.averageOrderValue || 0)}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
              <div className="flex justify-between text-xs font-semibold text-slate-500">
                <span>Customers &amp; Cancellations</span>
                <Users className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900">
                {kpis.repeatPurchaseRatePct || 0}% repeat
              </p>
              <p className="text-xs text-slate-500 flex items-center gap-2">
                <span>+{kpis.newCustomersInRange || 0} new</span>
                <span className="text-rose-600 inline-flex items-center gap-0.5">
                  <XCircle className="w-3 h-3" /> {kpis.cancelledOrdersCount || 0} cancelled ({formatINR(kpis.cancelledOrdersValue || 0)})
                </span>
              </p>
            </div>
          </div>

          {/* Interactive Sales Trend Chart */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-emerald-600" />
                  Sales Trend ({trendDays} Days)
                </h2>
                <p className="text-xs text-slate-500">Hover any bar to inspect daily revenue, profit, and order count</p>
              </div>
              <div className="flex gap-1.5">
                {['7', '30', '90'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setTrendDays(d)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border ${
                      trendDays === d
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>

            {hoveredIdx !== null && trends[hoveredIdx] && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex flex-wrap gap-4">
                <strong>{trends[hoveredIdx].date}</strong>
                <span>Orders: {trends[hoveredIdx].orders}</span>
                <span>Revenue: {formatINR(trends[hoveredIdx].revenue)}</span>
                <span>Profit: {formatINR(trends[hoveredIdx].profit)}</span>
              </div>
            )}

            <div className="h-48 flex items-end gap-1 pt-4 border-b border-slate-200 overflow-x-auto">
              {trends.map((pt, idx) => {
                const hPct = Math.max(2, Math.round(((pt.revenue || 0) / maxTrendRev) * 100));
                return (
                  <div
                    key={pt.date}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="flex-1 min-w-[8px] flex flex-col items-center justify-end h-full group cursor-pointer"
                    title={`${pt.date}: ${formatINR(pt.revenue)} (${pt.orders} orders)`}
                  >
                    <div
                      style={{ height: `${hPct}%` }}
                      className={`w-full rounded-t transition-colors ${
                        pt.revenue > 0
                          ? 'bg-emerald-500 group-hover:bg-emerald-700'
                          : 'bg-slate-200'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>{trends[0]?.date}</span>
              <span>{trends[trends.length - 1]?.date}</span>
            </div>
          </div>

          {/* Categories & Payment Methods */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-bold text-slate-900">Best-Performing Categories</h2>
              {bestCategories.length === 0 ? (
                <p className="text-sm text-slate-500">No category sales recorded in this period.</p>
              ) : (
                <div className="space-y-3">
                  {bestCategories.map((cat) => (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="text-slate-800">{cat.category}</span>
                        <span className="text-slate-900">
                          {formatINR(cat.revenue)} (Profit: {formatINR(cat.profit)})
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 rounded-full"
                          style={{ width: `${Math.max(4, Math.round((cat.revenue / maxCatRev) * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-bold text-slate-900">Revenue by Payment Method</h2>
              {paymentMethods.length === 0 ? (
                <p className="text-sm text-slate-500">No paid/completed orders in this period.</p>
              ) : (
                <div className="space-y-2.5">
                  {paymentMethods.map((pm) => (
                    <div
                      key={pm.method}
                      className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200"
                    >
                      <div>
                        <p className="font-bold text-sm text-slate-900">{pm.method}</p>
                        <p className="text-xs text-slate-500">{pm.orders} order(s) / sale(s)</p>
                      </div>
                      <p className="font-extrabold text-emerald-700">{formatINR(pm.revenue)}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Best-Selling Products Table */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-bold text-slate-900">Best-Selling Products</h2>
            {bestProducts.length === 0 ? (
              <p className="text-sm text-slate-500">No product sales recorded in this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="py-2 pr-4">Product</th>
                      <th className="py-2 pr-4">Category</th>
                      <th className="py-2 pr-4">Units Sold</th>
                      <th className="py-2 pr-4">Revenue</th>
                      <th className="py-2 pr-4">Cost</th>
                      <th className="py-2">Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bestProducts.map((p) => (
                      <tr key={p.productId}>
                        <td className="py-2.5 pr-4 font-semibold text-slate-900">{p.name}</td>
                        <td className="py-2.5 pr-4 text-slate-600">{p.category}</td>
                        <td className="py-2.5 pr-4 font-bold">{p.unitsSold}</td>
                        <td className="py-2.5 pr-4">{formatINR(p.revenue)}</td>
                        <td className="py-2.5 pr-4 text-slate-500">{formatINR(p.cost)}</td>
                        <td className="py-2.5 font-bold text-emerald-700">{formatINR(p.profit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}


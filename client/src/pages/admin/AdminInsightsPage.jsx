import { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  Users,
  Repeat,
  ShoppingBasket,
  MapPin,
  AlertCircle,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '../../api/client.js';
import { CATEGORIES, formatINR } from '../../utils/format.js';

export function AdminInsightsPage() {
  const [range, setRange] = useState('90d');
  const [category, setCategory] = useState('All');
  const [area, setArea] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadInsights = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ range, category });
      if (area.trim()) params.set('area', area.trim());
      const res = await apiFetch(`/api/analytics/customer-insights?${params.toString()}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [range, category, area]);

  useEffect(() => {
    const timer = setTimeout(loadInsights, 150);
    return () => clearTimeout(timer);
  }, [loadInsights]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Customer Purchase Insights</h1>
        <p className="text-sm text-slate-500">
          Analyze basket affinities, repeat cadence, delivery-area demand, lifetime value &amp; restock estimates
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3">
        <select
          value={range}
          onChange={(e) => setRange(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="30d">Last 30 Days</option>
          <option value="90d">Last 90 Days</option>
          <option value="month">This Month</option>
        </select>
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
        <input
          type="text"
          value={area}
          onChange={(e) => setArea(e.target.value)}
          placeholder="Filter by delivery area, landmark, or pincode..."
          className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
        />
      </div>

      {data?.estimateDisclaimer && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>{data.estimateDisclaimer}</span>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">Analyzing purchase history...</div>
      ) : (
        <>
          {/* Repeat Summary & Co-Purchases */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <Repeat className="w-4 h-4 text-emerald-600" />
                Repeat Purchase Patterns
              </h2>
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xl font-extrabold text-slate-900">
                    {data?.repeatSummary?.repeatCustomerCount || 0}
                  </p>
                  <p className="text-xs text-slate-500">Repeat Customers (2+ orders)</p>
                </div>
                <div className="rounded-xl bg-emerald-50 p-3">
                  <p className="text-xl font-extrabold text-emerald-800">
                    {data?.repeatSummary?.avgDaysBetweenOrders ?? 'N/A'}
                    {data?.repeatSummary?.avgDaysBetweenOrders !== null ? ' days' : ''}
                  </p>
                  <p className="text-xs text-emerald-700">Avg. Days Between Orders</p>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-bold uppercase text-slate-500">Frequently Bought Together</h3>
                {(data?.frequentlyBoughtTogether || []).length === 0 ? (
                  <p className="text-xs text-slate-500">Not enough multi-item orders yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {data.frequentlyBoughtTogether.map((pair, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50"
                      >
                        <span className="font-semibold text-slate-800">
                          {pair.productA} + {pair.productB}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                          {pair.coOccurrences}x together
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Area-Wise Demand */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-600" />
                Popular Products by Delivery Area
              </h2>
              {(data?.popularByArea || []).length === 0 ? (
                <p className="text-sm text-slate-500">No area order data found for this filter.</p>
              ) : (
                <div className="space-y-3 max-h-72 overflow-y-auto">
                  {data.popularByArea.map((grp) => (
                    <div key={grp.area} className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                      <p className="font-bold text-xs text-slate-900">{grp.area}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {grp.topProducts.map((tp) => (
                          <span
                            key={tp.productId}
                            className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-xs font-medium"
                          >
                            {tp.productName} ({tp.units})
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Estimated Restock & Future Demand Velocity */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                Restock Recommendations &amp; Estimated 14-Day Demand
              </h2>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                Historical Estimate Only
              </span>
            </div>

            {(data?.demandAndRestockEstimates || []).length === 0 ? (
              <p className="text-sm text-slate-500">No historical order velocity recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="py-2 pr-4">Product</th>
                      <th className="py-2 pr-4">Current Stock</th>
                      <th className="py-2 pr-4">Est. Daily Rate</th>
                      <th className="py-2 pr-4">Est. 14-Day Demand</th>
                      <th className="py-2">Suggested Restock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.demandAndRestockEstimates.map((row) => (
                      <tr key={row.productId}>
                        <td className="py-2.5 pr-4 font-semibold text-slate-900">
                          {row.name} <span className="text-xs text-slate-400">({row.unit})</span>
                        </td>
                        <td className="py-2.5 pr-4">{row.currentStock}</td>
                        <td className="py-2.5 pr-4 text-slate-600">{row.estimatedDailyVelocity}/day</td>
                        <td className="py-2.5 pr-4 text-slate-600">~{row.estimated14DayDemand} units</td>
                        <td className="py-2.5 font-bold text-emerald-700">
                          {row.recommendedRestockQty > 0 ? `+${row.recommendedRestockQty} units` : 'Stock sufficient'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Personalized Offers & Dormant Customers + LTV */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                Personalized Offer Ideas &amp; Inactive Customers
              </h2>
              {(data?.offerSuggestions || []).length === 0 && (data?.dormantCustomers || []).length === 0 ? (
                <p className="text-sm text-slate-500">No inactive or VIP offer patterns detected yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto">
                  {(data?.offerSuggestions || []).map((sug, idx) => (
                    <div key={idx} className="rounded-xl border border-slate-200 p-3 space-y-1">
                      <p className="font-bold text-xs text-slate-900">{sug.customerName}</p>
                      <p className="text-[11px] text-slate-500">{sug.reason}</p>
                      <p className="text-xs text-emerald-800 font-medium">{sug.suggestedOffer}</p>
                    </div>
                  ))}
                  {(data?.dormantCustomers || []).slice(0, 5).map((dc) => (
                    <div key={dc.customerId} className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 text-xs">
                      <p className="font-bold text-amber-950">
                        {dc.name} ({dc.phoneMasked})
                      </p>
                      <p className="text-amber-800">
                        Last ordered {dc.daysSinceLastOrder} days ago • Lifetime: {formatINR(dc.lifetimeSpent)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-600" />
                Customer Lifetime Spending &amp; Frequency
              </h2>
              {(data?.customerLifetimeRanking || []).length === 0 ? (
                <p className="text-sm text-slate-500">No customer orders recorded in this window.</p>
              ) : (
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="py-2 pr-3">Customer</th>
                        <th className="py-2 pr-3">Orders</th>
                        <th className="py-2 pr-3">Top Category</th>
                        <th className="py-2">Lifetime Spent</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.customerLifetimeRanking.map((c) => (
                        <tr key={c.customerId}>
                          <td className="py-2 pr-3 font-semibold text-slate-900">
                            {c.name}
                            <span className="block text-[10px] text-slate-400">{c.area}</span>
                          </td>
                          <td className="py-2 pr-3">{c.orderCount}</td>
                          <td className="py-2 pr-3 text-slate-600">{c.topCategory}</td>
                          <td className="py-2 font-bold text-emerald-700">{formatINR(c.lifetimeSpent)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Frequently Purchased Products */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <ShoppingBasket className="w-4 h-4 text-emerald-600" />
              Most Frequently Ordered Products
            </h2>
            {(data?.frequentlyPurchasedProducts || []).length === 0 ? (
              <p className="text-sm text-slate-500">No product order frequency data yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {data.frequentlyPurchasedProducts.map((fp) => (
                  <div
                    key={fp.productId}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <p className="font-bold text-slate-900">{fp.name}</p>
                    <p className="text-slate-500">
                      {fp.orderAppearances} orders • {fp.totalQuantity} units • {formatINR(fp.totalRevenue)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}


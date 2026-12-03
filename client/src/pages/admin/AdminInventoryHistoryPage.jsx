import { useCallback, useEffect, useState } from 'react';
import { Search, History } from 'lucide-react';
import { apiFetch } from '../../api/client.js';

const ACTION_LABELS = {
  initial_stock: 'Initial Stock',
  restock: 'Restock',
  manual_adjust: 'Manual Adjustment',
  physical_sale: 'Physical Shop Sale',
  online_order_reserved: 'Online Order Reserved',
  online_order_restored: 'Order Cancelled (Restored)',
  product_deleted: 'Product Deleted',
};

export default function AdminInventoryHistoryPage() {
  const [logs, setLogs] = useState([]);
  const [actionFilter, setActionFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (actionFilter !== 'all') params.set('action', actionFilter);
      if (search.trim()) params.set('search', search.trim());
      const data = await apiFetch(`/api/inventory/history?${params.toString()}`);
      setLogs(data.logs || []);
    } finally {
      setLoading(false);
    }
  }, [actionFilter, search]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Inventory History</h1>
        <p className="text-sm text-slate-500">
          Complete audit log of restocks, online orders, cancellations, and physical shop sales
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product name, order #, receipt #..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="all">All Actions</option>
          {Object.entries(ACTION_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading history...</div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <History className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm text-slate-500">No inventory movements recorded yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Change</th>
                  <th className="py-3 px-4">Stock After</th>
                  <th className="py-3 px-4">Reference / Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log._id}>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{log.productName}</td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700">
                      {ACTION_LABELS[log.action] || log.action}
                    </td>
                    <td className="py-3 px-4 font-bold">
                      <span
                        className={
                          log.quantityChange >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }
                      >
                        {log.quantityChange >= 0 ? `+${log.quantityChange}` : log.quantityChange}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {log.previousStock} &rarr; <strong>{log.newStock}</strong>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {log.referenceId ? (
                        <span className="font-semibold text-slate-800 mr-1">{log.referenceId}:</span>
                      ) : null}
                      {log.note}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}


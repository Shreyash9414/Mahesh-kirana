import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  Plus,
  Bell,
  Percent,
  Check,
  X,
  Trash2,
  AlertTriangle,
  ShieldAlert,
} from 'lucide-react';
import { apiFetch } from '../../api/client.js';
import { useStore } from '../../context/StoreContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatINR } from '../../utils/format.js';

export function AdminExpiryPage() {
  const { products, fetchProducts } = useStore();
  const { user } = useAuth();
  const isOwnerAdmin = user?.role === 'admin';

  const [windowFilter, setWindowFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [batches, setBatches] = useState([]);
  const [summary, setSummary] = useState({
    expiredCount: 0,
    expiredUnits: 0,
    expiring7Count: 0,
    expiring15Count: 0,
    expiring30Count: 0,
    pendingDiscountApprovals: 0,
  });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Add batch modal state
  const [addOpen, setAddOpen] = useState(false);
  const [batchForm, setBatchForm] = useState({
    productId: '',
    batchNumber: '',
    manufacturingDate: '',
    expiryDate: '',
    quantity: '',
    costPrice: '',
    note: '',
  });
  const [savingBatch, setSavingBatch] = useState(false);

  // Discount proposal state
  const [discountTarget, setDiscountTarget] = useState(null);
  const [discountPercent, setDiscountPercent] = useState('15');
  const [discountNote, setDiscountNote] = useState('');

  const loadBatches = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ window: windowFilter });
      if (search.trim()) params.set('search', search.trim());
      const data = await apiFetch(`/api/expiry/batches?${params.toString()}`);
      setBatches(data.batches || []);
      setSummary(data.summary || {});
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [windowFilter, search]);

  useEffect(() => {
    loadBatches();
  }, [loadBatches]);

  const handleAddBatch = async (e) => {
    e.preventDefault();
    setSavingBatch(true);
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch('/api/expiry/batches', {
        method: 'POST',
        body: JSON.stringify(batchForm),
      });
      setAddOpen(false);
      setBatchForm({
        productId: '',
        batchNumber: '',
        manufacturingDate: '',
        expiryDate: '',
        quantity: '',
        costPrice: '',
        note: '',
      });
      await Promise.all([loadBatches(), fetchProducts()]);
      setFeedback({ type: 'success', text: 'Stock batch added and FEFO expiry order updated.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingBatch(false);
    }
  };

  const handleProposeDiscount = async (e) => {
    e.preventDefault();
    if (!discountTarget) return;
    setFeedback({ type: '', text: '' });
    try {
      const data = await apiFetch(`/api/expiry/batches/${discountTarget._id}/discount`, {
        method: 'POST',
        body: JSON.stringify({
          discountPercent: Number(discountPercent),
          note: discountNote,
        }),
      });
      setDiscountTarget(null);
      setDiscountNote('');
      await loadBatches();
      setFeedback({ type: 'success', text: data.message });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleApproveDiscount = async (batchId, decision) => {
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/api/expiry/batches/${batchId}/approve-discount`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await Promise.all([loadBatches(), fetchProducts()]);
      setFeedback({
        type: 'success',
        text: `Near-expiry discount ${decision}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDisposeBatch = async (batch) => {
    if (!window.confirm(`Dispose batch ${batch.batchNumber} (${batch.remainingQuantity} units)?`)) {
      return;
    }
    try {
      await apiFetch(`/api/expiry/batches/${batch._id}/dispose`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Removed & disposed from Expiry Management' }),
      });
      await Promise.all([loadBatches(), fetchProducts()]);
      setFeedback({ type: 'success', text: `Batch ${batch.batchNumber} marked disposed.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const triggerAlerts = async () => {
    try {
      const res = await apiFetch('/api/expiry/check-alerts', { method: 'POST' });
      setFeedback({
        type: 'success',
        text: `Checked near-expiry stock. Sent ${res.notifiedCount || 0} new admin notification(s).`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Expiry Date Management (FEFO)</h1>
          <p className="text-sm text-slate-500">
            First Expired, First Out batch tracking — expired stock is automatically blocked from sale
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={triggerAlerts}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100"
          >
            <Bell className="w-4 h-4" />
            Send Expiry Alerts
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
          >
            <Plus className="w-4 h-4" />
            Add Stock Batch
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setWindowFilter('expired')}
          className={`rounded-2xl border p-4 text-left transition ${
            windowFilter === 'expired'
              ? 'border-rose-400 bg-rose-50'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <p className="text-xs font-semibold text-rose-700 flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5" />
            Expired (Blocked)
          </p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{summary.expiredCount || 0}</p>
          <p className="text-xs text-slate-500">{summary.expiredUnits || 0} units unsellable</p>
        </button>

        <button
          type="button"
          onClick={() => setWindowFilter('7')}
          className={`rounded-2xl border p-4 text-left transition ${
            windowFilter === '7' ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <p className="text-xs font-semibold text-amber-700">Expiring &le; 7 Days</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{summary.expiring7Count || 0}</p>
          <p className="text-xs text-slate-500">Immediate action window</p>
        </button>

        <button
          type="button"
          onClick={() => setWindowFilter('15')}
          className={`rounded-2xl border p-4 text-left transition ${
            windowFilter === '15' ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <p className="text-xs font-semibold text-emerald-700">Expiring &le; 15 Days</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{summary.expiring15Count || 0}</p>
          <p className="text-xs text-slate-500">Plan markdown offers</p>
        </button>

        <button
          type="button"
          onClick={() => setWindowFilter('30')}
          className={`rounded-2xl border p-4 text-left transition ${
            windowFilter === '30' ? 'border-sky-400 bg-sky-50' : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <p className="text-xs font-semibold text-sky-700">Expiring &le; 30 Days</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{summary.expiring30Count || 0}</p>
          <p className="text-xs text-slate-500">{summary.pendingDiscountApprovals || 0} pending approvals</p>
        </button>
      </div>

      {feedback.text && (
        <div
          className={`p-3 rounded-xl border text-sm ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product name, SKU, or batch number..."
          className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
        />
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: 'All Batches' },
            { id: 'expired', label: 'Expired Only' },
            { id: '7', label: '7 Days' },
            { id: '15', label: '15 Days' },
            { id: '30', label: '30 Days' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWindowFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                windowFilter === tab.id
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Batches Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading batches...</div>
        ) : batches.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CalendarClock className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm text-slate-500">No batches match this expiry window.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Batch # (FEFO)</th>
                  <th className="py-3 px-4">Remaining Qty</th>
                  <th className="py-3 px-4">Mfg Date</th>
                  <th className="py-3 px-4">Expiry Date</th>
                  <th className="py-3 px-4">Days Left</th>
                  <th className="py-3 px-4">Near-Expiry Discount</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.map((b) => {
                  const disc = b.nearExpiryDiscount || {};
                  return (
                    <tr key={b._id} className={b.isExpired ? 'bg-rose-50/40' : ''}>
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900">{b.product?.name || 'Product'}</p>
                        <p className="text-xs text-slate-500">
                          {b.product?.unit} • Sell: {formatINR(b.product?.price || 0)}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-800">{b.batchNumber}</td>
                      <td className="py-3 px-4 font-bold">{b.remainingQuantity}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {b.manufacturingDate ? new Date(b.manufacturingDate).toLocaleDateString('en-IN') : '-'}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-slate-800">
                        {new Date(b.expiryDate).toLocaleDateString('en-IN')}
                      </td>
                      <td className="py-3 px-4">
                        {b.isExpired ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-xs font-bold">
                            <AlertTriangle className="w-3 h-3" />
                            Expired (Blocked)
                          </span>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                              b.daysRemaining <= 7
                                ? 'bg-amber-100 text-amber-800'
                                : b.daysRemaining <= 15
                                ? 'bg-yellow-100 text-yellow-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {b.daysRemaining} day(s)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {disc.status === 'approved' ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                            Active: {disc.discountPercent}% off ({formatINR(disc.discountedPrice)})
                          </span>
                        ) : disc.status === 'pending_approval' ? (
                          <div className="space-y-1">
                            <span className="inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                              Pending Admin Approval ({disc.discountPercent}% off)
                            </span>
                            {isOwnerAdmin && (
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleApproveDiscount(b._id, 'approved')}
                                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-bold"
                                >
                                  <Check className="w-3 h-3" /> Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleApproveDiscount(b._id, 'rejected')}
                                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold"
                                >
                                  <X className="w-3 h-3" /> Reject
                                </button>
                              </div>
                            )}
                          </div>
                        ) : disc.status === 'rejected' ? (
                          <span className="text-slate-400">Rejected</span>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {!b.isExpired && (
                          <button
                            type="button"
                            onClick={() => {
                              setDiscountTarget(b);
                              setDiscountPercent('15');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100"
                          >
                            <Percent className="w-3.5 h-3.5" />
                            Discount
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDisposeBatch(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Dispose
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Batch Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Add Product Stock Batch</h2>
              <button type="button" onClick={() => setAddOpen(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddBatch} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Product *</label>
                <select
                  required
                  value={batchForm.productId}
                  onChange={(e) => setBatchForm({ ...batchForm, productId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">Select product...</option>
                  {products.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} ({p.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Number *</label>
                  <input
                    type="text"
                    required
                    value={batchForm.batchNumber}
                    onChange={(e) => setBatchForm({ ...batchForm, batchNumber: e.target.value })}
                    placeholder="e.g. B-2026-01"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity *</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={batchForm.quantity}
                    onChange={(e) => setBatchForm({ ...batchForm, quantity: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mfg Date</label>
                  <input
                    type="date"
                    value={batchForm.manufacturingDate}
                    onChange={(e) => setBatchForm({ ...batchForm, manufacturingDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Expiry Date *</label>
                  <input
                    type="date"
                    required
                    value={batchForm.expiryDate}
                    onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Cost Price (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={batchForm.costPrice}
                  onChange={(e) => setBatchForm({ ...batchForm, costPrice: e.target.value })}
                  placeholder="Purchase price per unit"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBatch}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                >
                  {savingBatch ? 'Saving...' : 'Save Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Discount Proposal Modal */}
      {discountTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Create Near-Expiry Discount ({discountTarget.batchNumber})
              </h2>
              <button type="button" onClick={() => setDiscountTarget(null)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Near-expiry discounts are never auto-applied. They require explicit Admin approval before going live.
            </p>
            <form onSubmit={handleProposeDiscount} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Discount % (1–90)</label>
                <input
                  type="number"
                  min="1"
                  max="90"
                  required
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Note</label>
                <input
                  type="text"
                  value={discountNote}
                  onChange={(e) => setDiscountNote(e.target.value)}
                  placeholder="e.g. Clearance 20% off (expiring soon)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDiscountTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold"
                >
                  Submit for Admin Approval
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}


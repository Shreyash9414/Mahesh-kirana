import { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, Edit3, Power, IndianRupee, X } from 'lucide-react';
import { apiFetch } from '../../api/client.js';
import { useStore } from '../../context/StoreContext.jsx';
import { formatINR, formatIndianPhone } from '../../utils/format.js';

export function AdminSuppliersPage() {
  const { products } = useStore();
  const [suppliers, setSuppliers] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Supplier modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    companyName: '',
    phone: '',
    email: '',
    address: '',
    gstNumber: '',
    paymentTerms: 'Net 15',
    suppliedProductIds: [],
    notes: '',
  });

  // Invoice modal
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [invForm, setInvForm] = useState({
    supplierId: '',
    invoiceNumber: '',
    amount: '',
    dueDate: '',
    notes: '',
  });

  // Payment modal
  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    paymentMethod: 'Bank Transfer',
    reference: '',
    note: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [supRes, invRes] = await Promise.all([
        apiFetch('/api/suppliers'),
        apiFetch('/api/suppliers/invoices'),
      ]);
      setSuppliers(supRes.suppliers || []);
      setInvoices(invRes.invoices || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      companyName: '',
      phone: '',
      email: '',
      address: '',
      gstNumber: '',
      paymentTerms: 'Net 15',
      suppliedProductIds: [],
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (sup) => {
    setEditing(sup);
    setForm({
      name: sup.name,
      companyName: sup.companyName || '',
      phone: sup.phone,
      email: sup.email || '',
      address: sup.address || '',
      gstNumber: sup.gstNumber || '',
      paymentTerms: sup.paymentTerms || 'On Delivery',
      suppliedProductIds: (sup.suppliedProducts || []).map((sp) => sp.product?._id || sp.product),
      notes: sup.notes || '',
    });
    setModalOpen(true);
  };

  const handleSaveSupplier = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      const suppliedProducts = form.suppliedProductIds.map((pid) => {
        const prod = products.find((p) => p._id === pid);
        return {
          product: pid,
          sku: prod?.sku || '',
          defaultPurchasePrice: prod?.costPrice || 0,
        };
      });

      const payload = { ...form, suppliedProducts };
      if (editing) {
        await apiFetch(`/api/suppliers/${editing._id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadAll();
      setFeedback({ type: 'success', text: `Supplier ${editing ? 'updated' : 'added'} successfully.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const toggleStatus = async (sup) => {
    try {
      await apiFetch(`/api/suppliers/${sup._id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !sup.isActive }),
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleCreateInvoice = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch('/api/suppliers/invoices', {
        method: 'POST',
        body: JSON.stringify({
          ...invForm,
          amount: Number(invForm.amount),
        }),
      });
      setInvModalOpen(false);
      setInvForm({ supplierId: '', invoiceNumber: '', amount: '', dueDate: '', notes: '' });
      await loadAll();
      setFeedback({ type: 'success', text: 'Supplier invoice recorded.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!payTarget) return;
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/api/suppliers/invoices/${payTarget._id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          ...payForm,
          amount: Number(payForm.amount),
          paymentKey: `pay-${payTarget._id}-${Date.now()}`,
        }),
      });
      setPayTarget(null);
      setPayForm({ amount: '', paymentMethod: 'Bank Transfer', reference: '', note: '' });
      await loadAll();
      setFeedback({ type: 'success', text: 'Supplier payment recorded.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const totalOutstanding = invoices.reduce((s, inv) => s + (inv.outstandingAmount || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Supplier Management</h1>
          <p className="text-sm text-slate-500">
            Manage wholesale suppliers, product mappings, invoices, and outstanding payment balances
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setInvModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <IndianRupee className="w-3.5 h-3.5 text-emerald-600" />
            Record Invoice
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
          >
            <Plus className="w-4 h-4" />
            Add Supplier
          </button>
        </div>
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

      {/* Suppliers Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading suppliers...</div>
        ) : suppliers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Building2 className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm text-slate-500">No suppliers registered yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Supplier / Company</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Payment Terms</th>
                  <th className="py-3 px-4">Total Purchased</th>
                  <th className="py-3 px-4">Outstanding Due</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {suppliers.map((s) => (
                  <tr key={s._id} className={!s.isActive ? 'opacity-60 bg-slate-50' : ''}>
                    <td className="py-3 px-4">
                      <p className="font-bold text-slate-900">{s.name}</p>
                      <p className="text-xs text-slate-500">
                        {s.companyName || 'Independent Supplier'} • {(s.suppliedProducts || []).length} product(s)
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      <p>{formatIndianPhone(s.phone)}</p>
                      <p className="text-slate-500">{s.email || s.address || '-'}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{s.paymentTerms}</td>
                    <td className="py-3 px-4 font-semibold">{formatINR(s.metrics?.totalPurchased || 0)}</td>
                    <td className="py-3 px-4 font-bold text-rose-700">
                      {formatINR(s.metrics?.outstandingTotal || 0)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                          s.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {s.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(s)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-emerald-50"
                        title="Edit supplier"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStatus(s)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
                        title={s.isActive ? 'Deactivate' : 'Activate'}
                      >
                        <Power className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Invoices & Payments Ledger */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-slate-900">Supplier Invoices &amp; Outstanding Balances</h2>
          <span className="text-sm font-bold text-rose-700">
            Total Outstanding: {formatINR(totalOutstanding)}
          </span>
        </div>

        {invoices.length === 0 ? (
          <p className="text-sm text-slate-500">No supplier invoices recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2 pr-4">Invoice #</th>
                  <th className="py-2 pr-4">Supplier</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2 pr-4">Paid</th>
                  <th className="py-2 pr-4">Balance</th>
                  <th className="py-2 pr-4">Due Date</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv._id}>
                    <td className="py-2.5 pr-4 font-mono text-xs font-bold">{inv.invoiceNumber}</td>
                    <td className="py-2.5 pr-4">{inv.supplierName}</td>
                    <td className="py-2.5 pr-4">{formatINR(inv.amount)}</td>
                    <td className="py-2.5 pr-4 text-emerald-700">{formatINR(inv.paidAmount)}</td>
                    <td className="py-2.5 pr-4 font-bold text-rose-700">
                      {formatINR(inv.outstandingAmount)}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-slate-500">
                      {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('en-IN') : '-'}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                          inv.status === 'paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : inv.status === 'partial'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      {inv.status !== 'paid' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(inv);
                            setPayForm({
                              amount: String(inv.outstandingAmount),
                              paymentMethod: 'Bank Transfer',
                              reference: '',
                              note: '',
                            });
                          }}
                          className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                        >
                          Record Payment
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Supplier Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editing ? 'Edit Supplier' : 'Add New Supplier'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveSupplier} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Company Name</label>
                  <input
                    type="text"
                    value={form.companyName}
                    onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone *</label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Terms</label>
                  <input
                    type="text"
                    value={form.paymentTerms}
                    onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
                    placeholder="e.g. Net 15, On Delivery"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN (optional)</label>
                  <input
                    type="text"
                    value={form.gstNumber}
                    onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Supplied Products</label>
                <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 p-2 space-y-1">
                  {products.map((p) => {
                    const checked = form.suppliedProductIds.includes(p._id);
                    return (
                      <label key={p._id} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setForm((prev) => ({
                              ...prev,
                              suppliedProductIds: checked
                                ? prev.suppliedProductIds.filter((id) => id !== p._id)
                                : [...prev.suppliedProductIds, p._id],
                            }))
                          }
                        />
                        <span>{p.name} ({p.unit})</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
                  Save Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Invoice Modal */}
      {invModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Record Supplier Invoice</h2>
              <button type="button" onClick={() => setInvModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateInvoice} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier *</label>
                <select
                  required
                  value={invForm.supplierId}
                  onChange={(e) => setInvForm({ ...invForm, supplierId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">Select supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice Number *</label>
                <input
                  type="text"
                  required
                  value={invForm.invoiceNumber}
                  onChange={(e) => setInvForm({ ...invForm, invoiceNumber: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={invForm.amount}
                    onChange={(e) => setInvForm({ ...invForm, amount: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={invForm.dueDate}
                    onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setInvModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
                  Save Invoice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Record Payment • {payTarget.invoiceNumber}
              </h2>
              <button type="button" onClick={() => setPayTarget(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Outstanding balance: <strong>{formatINR(payTarget.outstandingAmount)}</strong>
            </p>
            <form onSubmit={handleRecordPayment} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Amount (₹) *</label>
                <input
                  type="number"
                  min="0.01"
                  max={payTarget.outstandingAmount}
                  step="0.01"
                  required
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Method</label>
                <select
                  value={payForm.paymentMethod}
                  onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Transaction Reference</label>
                <input
                  type="text"
                  value={payForm.reference}
                  onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
                  Confirm Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}


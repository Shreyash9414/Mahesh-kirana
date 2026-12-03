import { useCallback, useEffect, useState } from 'react';
import {
  ClipboardList,
  Plus,
  Check,
  Send,
  PackageCheck,
  X,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '../../api/client.js';
import { useStore } from '../../context/StoreContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatINR } from '../../utils/format.js';

export function AdminPurchaseOrdersPage() {
  const { products, fetchProducts } = useStore();
  const { user } = useAuth();
  const isOwnerAdmin = user?.role === 'admin';

  const [pos, setPos] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Draft PO modal
  const [createOpen, setCreateOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poExpectedDate, setPoExpectedDate] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poItems, setPoItems] = useState([{ productId: '', orderedQuantity: '10', purchasePrice: '0' }]);

  // Verify & receive modal (admin only)
  const [receiveTarget, setReceiveTarget] = useState(null);
  const [receiveLines, setReceiveLines] = useState([]);
  const [receiveInvoiceNo, setReceiveInvoiceNo] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [poRes, supRes, sugRes] = await Promise.all([
        apiFetch('/api/suppliers/purchase-orders'),
        apiFetch('/api/suppliers'),
        apiFetch('/api/suppliers/purchase-suggestions'),
      ]);
      setPos(poRes.purchaseOrders || []);
      setSuppliers(supRes.suppliers || []);
      setSuggestions(sugRes.suggestions || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreatePo = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch('/api/suppliers/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: poSupplierId,
          expectedDeliveryDate: poExpectedDate || null,
          notes: poNotes,
          items: poItems
            .filter((i) => i.productId)
            .map((i) => ({
              productId: i.productId,
              orderedQuantity: Number(i.orderedQuantity),
              purchasePrice: Number(i.purchasePrice),
            })),
        }),
      });
      setCreateOpen(false);
      await loadAll();
      setFeedback({ type: 'success', text: 'Draft Purchase Order created (awaiting Admin approval).' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const prefillFromSuggestion = (sug) => {
    setPoSupplierId(sug.preferredSupplier?.supplierId || suppliers.find((s) => s.isActive)?._id || '');
    setPoItems([
      {
        productId: sug.productId,
        orderedQuantity: String(sug.suggestedOrderQty),
        purchasePrice: String(sug.suggestedPurchasePrice || 0),
      },
    ]);
    setCreateOpen(true);
  };

  const handlePoAction = async (poId, action) => {
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/api/suppliers/purchase-orders/${poId}/${action}`, { method: 'POST' });
      await loadAll();
      setFeedback({ type: 'success', text: `Purchase Order ${action} successful.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const openReceiveModal = (po) => {
    setReceiveTarget(po);
    setReceiveInvoiceNo('');
    setReceiveLines(
      po.items.map((it) => ({
        productId: it.product,
        productName: it.productName,
        remaining: Math.max(0, it.orderedQuantity - it.receivedQuantity),
        quantity: String(Math.max(0, it.orderedQuantity - it.receivedQuantity)),
        purchasePrice: String(it.purchasePrice),
        batchNumber: '',
        expiryDate: '',
      }))
    );
  };

  const handleVerifyReceipt = async (e) => {
    e.preventDefault();
    if (!receiveTarget) return;
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/api/suppliers/purchase-orders/${receiveTarget._id}/receive`, {
        method: 'POST',
        body: JSON.stringify({
          receiptKey: `grn-${receiveTarget._id}-${Date.now()}`,
          invoiceNumber: receiveInvoiceNo,
          items: receiveLines
            .filter((l) => Number(l.quantity) > 0)
            .map((l) => ({
              productId: l.productId,
              quantity: Number(l.quantity),
              purchasePrice: Number(l.purchasePrice),
              batchNumber: l.batchNumber,
              expiryDate: l.expiryDate || null,
            })),
        }),
      });
      setReceiveTarget(null);
      await Promise.all([loadAll(), fetchProducts()]);
      setFeedback({ type: 'success', text: 'Received quantities verified and added to inventory.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Purchase Orders &amp; Stock Receipts</h1>
          <p className="text-sm text-slate-500">
            Create draft POs, require Admin approval before sending, and verify partial/full deliveries into inventory
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setPoSupplierId(suppliers.find((s) => s.isActive)?._id || '');
            setPoItems([{ productId: products[0]?._id || '', orderedQuantity: '10', purchasePrice: String(products[0]?.costPrice || 0) }]);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
        >
          <Plus className="w-4 h-4" />
          New Purchase Order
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

      {/* Low Stock Suggestions */}
      {suggestions.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <AlertTriangle className="w-4 h-4" />
            Low-Stock Purchase Suggestions ({suggestions.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {suggestions.slice(0, 8).map((s) => (
              <div
                key={s.productId}
                className="bg-white rounded-xl border border-amber-200 px-3 py-2 text-xs flex items-center gap-3"
              >
                <div>
                  <p className="font-bold text-slate-900">{s.name}</p>
                  <p className="text-slate-500">
                    Stock: {s.currentStock} • Suggest: +{s.suggestedOrderQty}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => prefillFromSuggestion(s)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold"
                >
                  Create PO
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* POs List */}
      <div className="space-y-3">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading purchase orders...</div>
        ) : pos.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
            <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm text-slate-500">No purchase orders created yet.</p>
          </div>
        ) : (
          pos.map((po) => (
            <div key={po._id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-slate-900">{po.poNumber}</span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-800">
                      {po.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Supplier: <strong>{po.supplierName}</strong> • Total: {formatINR(po.totalAmount)}
                    {po.expectedDeliveryDate
                      ? ` • Expected: ${new Date(po.expectedDeliveryDate).toLocaleDateString('en-IN')}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {po.status === 'draft' && isOwnerAdmin && (
                    <button
                      type="button"
                      onClick={() => handlePoAction(po._id, 'approve')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve PO
                    </button>
                  )}
                  {po.status === 'approved' && (
                    <button
                      type="button"
                      onClick={() => handlePoAction(po._id, 'send')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold"
                    >
                      <Send className="w-3.5 h-3.5" /> Mark Sent
                    </button>
                  )}
                  {['sent', 'partially_received', 'approved'].includes(po.status) && isOwnerAdmin && (
                    <button
                      type="button"
                      onClick={() => openReceiveModal(po)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                    >
                      <PackageCheck className="w-3.5 h-3.5" /> Verify &amp; Receive
                    </button>
                  )}
                  {!['received', 'cancelled'].includes(po.status) && (
                    <button
                      type="button"
                      onClick={() => handlePoAction(po._id, 'cancel')}
                      className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-500">
                    <tr>
                      <th className="py-1 pr-3">Product</th>
                      <th className="py-1 pr-3">Ordered</th>
                      <th className="py-1 pr-3">Received</th>
                      <th className="py-1 pr-3">Unit Cost</th>
                      <th className="py-1">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {po.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 pr-3 font-semibold text-slate-800">{it.productName}</td>
                        <td className="py-1.5 pr-3">{it.orderedQuantity} {it.unit}</td>
                        <td className="py-1.5 pr-3 font-bold text-emerald-700">{it.receivedQuantity}</td>
                        <td className="py-1.5 pr-3">{formatINR(it.purchasePrice)}</td>
                        <td className="py-1.5 font-semibold">{formatINR(it.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create PO Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Create Draft Purchase Order</h2>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreatePo} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier *</label>
                  <select
                    required
                    value={poSupplierId}
                    onChange={(e) => setPoSupplierId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">Select supplier...</option>
                    {suppliers.filter((s) => s.isActive).map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Delivery</label>
                  <input
                    type="date"
                    value={poExpectedDate}
                    onChange={(e) => setPoExpectedDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-semibold text-slate-700">Order Items</label>
                  <button
                    type="button"
                    onClick={() =>
                      setPoItems((prev) => [
                        ...prev,
                        { productId: products[0]?._id || '', orderedQuantity: '5', purchasePrice: '0' },
                      ])
                    }
                    className="text-xs font-bold text-emerald-700 hover:underline"
                  >
                    + Add Line
                  </button>
                </div>
                {poItems.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <select
                      required
                      value={line.productId}
                      onChange={(e) => {
                        const val = e.target.value;
                        const p = products.find((x) => x._id === val);
                        setPoItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, productId: val, purchasePrice: String(p?.costPrice || 0) }
                              : row
                          )
                        );
                      }}
                      className="col-span-6 px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                    >
                      <option value="">Select product...</option>
                      {products.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      placeholder="Qty"
                      value={line.orderedQuantity}
                      onChange={(e) =>
                        setPoItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, orderedQuantity: e.target.value } : row))
                        )
                      }
                      className="col-span-3 px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Cost ₹"
                      value={line.purchasePrice}
                      onChange={(e) =>
                        setPoItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, purchasePrice: e.target.value } : row))
                        )
                      }
                      className="col-span-3 px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
                  Create Draft PO
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Verify & Receive Modal (Admin-only) */}
      {receiveTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Verify &amp; Receive Stock • {receiveTarget.poNumber}
              </h2>
              <button type="button" onClick={() => setReceiveTarget(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleVerifyReceipt} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Supplier Invoice Number (optional — auto-creates payable invoice)
                </label>
                <input
                  type="text"
                  value={receiveInvoiceNo}
                  onChange={(e) => setReceiveInvoiceNo(e.target.value)}
                  placeholder="e.g. INV-SUP-104"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="space-y-2">
                {receiveLines.map((line, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 p-3 space-y-2">
                    <div className="flex justify-between text-xs font-bold text-slate-900">
                      <span>{line.productName}</span>
                      <span className="text-slate-500">Remaining: {line.remaining}</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <input
                        type="number"
                        min="0"
                        max={line.remaining}
                        placeholder="Receive Qty"
                        value={line.quantity}
                        onChange={(e) =>
                          setReceiveLines((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Cost ₹"
                        value={line.purchasePrice}
                        onChange={(e) =>
                          setReceiveLines((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, purchasePrice: e.target.value } : r))
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200"
                      />
                      <input
                        type="text"
                        placeholder="Batch # (opt)"
                        value={line.batchNumber}
                        onChange={(e) =>
                          setReceiveLines((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, batchNumber: e.target.value } : r))
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200"
                      />
                      <input
                        type="date"
                        title="Expiry Date (optional)"
                        value={line.expiryDate}
                        onChange={(e) =>
                          setReceiveLines((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, expiryDate: e.target.value } : r))
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setReceiveTarget(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
                  Verify &amp; Update Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}


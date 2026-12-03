import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, Plus, Minus, Trash2, Store, CheckCircle2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { apiFetch } from '../../api/client.js';
import { formatINR } from '../../utils/format.js';

export default function AdminPhysicalSalePage() {
  const { products, fetchProducts } = useStore();
  const [search, setSearch] = useState('');
  const [billItems, setBillItems] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [customerPhone, setCustomerPhone] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [recentSales, setRecentSales] = useState([]);

  const loadSales = useCallback(async () => {
    try {
      const data = await apiFetch('/api/inventory/physical-sales');
      setRecentSales(data.sales || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const matchingProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => p.stock > 0)
      .filter((p) => {
        if (!q) return true;
        return `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(q);
      })
      .slice(0, 20);
  }, [products, search]);

  const addToBill = (product) => {
    setSuccessMsg('');
    setError('');
    setBillItems((prev) => {
      const existing = prev.find((i) => i.productId === product._id);
      if (existing) {
        if (existing.quantity >= product.stock) return prev;
        return prev.map((i) =>
          i.productId === product._id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          productId: product._id,
          name: product.name,
          unit: product.unit,
          price: product.price,
          maxStock: product.stock,
          quantity: 1,
        },
      ];
    });
  };

  const updateBillQty = (productId, qty) => {
    if (qty <= 0) {
      setBillItems((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    setBillItems((prev) =>
      prev.map((i) =>
        i.productId === productId ? { ...i, quantity: Math.min(qty, i.maxStock) } : i
      )
    );
  };

  const billTotal = billItems.reduce((sum, i) => sum + i.price * i.quantity, 0);

  const handleRecordSale = async (e) => {
    e.preventDefault();
    if (billItems.length === 0) return;
    setSubmitting(true);
    setError('');
    setSuccessMsg('');
    try {
      const data = await apiFetch('/api/inventory/physical-sales', {
        method: 'POST',
        body: JSON.stringify({
          items: billItems.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          paymentMethod,
          customerPhone,
          note,
        }),
      });
      setBillItems([]);
      setCustomerPhone('');
      setNote('');
      setSuccessMsg(
        `Recorded sale ${data.sale.receiptNumber} (${formatINR(
          data.sale.totalAmount
        )}). Online stock updated automatically.`
      );
      await Promise.all([fetchProducts(), loadSales()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Record Physical Shop Sale</h1>
        <p className="text-sm text-slate-500">
          When items are sold at the counter, record them here so online stock stays synchronized.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Product Selector */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item by name or scan/type SKU..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto">
            {matchingProducts.map((p) => (
              <button
                key={p._id}
                type="button"
                onClick={() => addToBill(p)}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/50 text-left transition cursor-pointer"
              >
                <div className="min-w-0 pr-2">
                  <p className="font-semibold text-sm text-slate-900 truncate">{p.name}</p>
                  <p className="text-xs text-slate-500">
                    {p.unit} • Stock: {p.stock}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-sm text-emerald-700">{formatINR(p.price)}</p>
                  <span className="text-[11px] font-semibold text-emerald-600">+ Add</span>
                </div>
              </button>
            ))}
            {matchingProducts.length === 0 && (
              <p className="col-span-2 text-sm text-slate-500 py-8 text-center">
                No in-stock products match your search.
              </p>
            )}
          </div>
        </div>

        {/* Walk-in Bill */}
        <form
          onSubmit={handleRecordSale}
          className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2">
            <Store className="w-5 h-5 text-emerald-600" />
            <h2 className="font-bold text-slate-900">Counter Bill</h2>
          </div>

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {error}
            </div>
          )}

          {billItems.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-xl">
              Tap products on the left to add them to this counter sale.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {billItems.map((item) => (
                <div key={item.productId} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{item.name}</p>
                    <p className="text-xs text-slate-500">
                      {item.unit} • {formatINR(item.price)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateBillQty(item.productId, item.quantity - 1)}
                      className="p-1 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateBillQty(item.productId, item.quantity + 1)}
                      disabled={item.quantity >= item.maxStock}
                      className="p-1 rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateBillQty(item.productId, 0)}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex gap-2">
              {['Cash', 'UPI'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    paymentMethod === m
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="Customer mobile (optional)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (optional)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />

            <div className="flex justify-between font-extrabold text-base text-slate-900 pt-1">
              <span>Bill Total</span>
              <span>{formatINR(billTotal)}</span>
            </div>

            <button
              type="submit"
              disabled={billItems.length === 0 || submitting}
              className="w-full py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Recording...' : `Record Sale & Deduct Stock`}
            </button>
          </div>
        </form>
      </div>

      {/* Recent Physical Sales */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h2 className="font-bold text-slate-900">Recent Counter Sales</h2>
        {recentSales.length === 0 ? (
          <p className="text-sm text-slate-500">No walk-in counter sales recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2 pr-4">Receipt #</th>
                  <th className="py-2 pr-4">Date &amp; Time</th>
                  <th className="py-2 pr-4">Items</th>
                  <th className="py-2 pr-4">Payment</th>
                  <th className="py-2">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentSales.slice(0, 15).map((s) => (
                  <tr key={s._id}>
                    <td className="py-2.5 pr-4 font-bold text-slate-900">{s.receiptNumber}</td>
                    <td className="py-2.5 pr-4 text-xs text-slate-500">
                      {new Date(s.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-slate-700">
                      {s.items.map((i) => `${i.name} (${i.quantity})`).join(', ')}
                    </td>
                    <td className="py-2.5 pr-4 text-xs font-semibold">{s.paymentMethod}</td>
                    <td className="py-2.5 font-bold text-emerald-700">{formatINR(s.totalAmount)}</td>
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


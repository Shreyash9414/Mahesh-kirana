import { useCallback, useEffect, useState } from 'react';
import { MessageCircle, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../../api/client.js';
import { useStore } from '../../context/StoreContext.jsx';
import { computeWhatsAppSubmissionHash, formatINR, formatIndianPhone } from '../../utils/format.js';
import { OrderStatusBadge } from '../../components/StatusBadge.jsx';

export default function AdminWhatsAppOrdersPage() {
  const { products, fetchProducts } = useStore();
  const [orders, setOrders] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfillmentType, setFulfillmentType] = useState('delivery');
  const [fullAddress, setFullAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedItems, setSelectedItems] = useState([]);
  const [productPick, setProductPick] = useState('');
  const [qtyPick, setQtyPick] = useState('1');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadWhatsAppOrders = useCallback(async () => {
    const data = await apiFetch('/api/orders?orderSource=whatsapp');
    setOrders(data.orders || []);
  }, []);

  useEffect(() => {
    loadWhatsAppOrders();
  }, [loadWhatsAppOrders]);

  const addItemToOrder = () => {
    const prod = products.find((p) => p._id === productPick);
    if (!prod) return;
    const q = Math.max(1, Number(qtyPick) || 1);
    setSelectedItems((prev) => {
      const existing = prev.find((i) => i.productId === prod._id);
      if (existing) {
        return prev.map((i) =>
          i.productId === prod._id ? { ...i, quantity: i.quantity + q } : i
        );
      }
      return [
        ...prev,
        { productId: prod._id, name: prod.name, unit: prod.unit, price: prod.price, quantity: q },
      ];
    });
    setProductPick('');
    setQtyPick('1');
  };

  const handleRecordOrder = async (e) => {
    e.preventDefault();
    if (selectedItems.length === 0) {
      setErr('Please add at least one product.');
      return;
    }
    setSubmitting(true);
    setErr('');
    setMsg('');
    try {
      const hash = computeWhatsAppSubmissionHash(
        selectedItems,
        `${customerPhone}::${fullAddress}`,
        fulfillmentType
      );
      const data = await apiFetch('/api/orders/whatsapp-admin', {
        method: 'POST',
        body: JSON.stringify({
          customerName,
          customerPhone,
          fulfillmentType,
          deliveryAddress: { fullAddress },
          items: selectedItems.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          notes,
          whatsappSubmissionHash: hash,
        }),
      });
      setMsg(
        data.deduplicated
          ? `Order ${data.order.orderNumber} was already recorded (duplicate prevented).`
          : `WhatsApp order ${data.order.orderNumber} recorded and stock deducted.`
      );
      setCustomerName('');
      setCustomerPhone('');
      setFullAddress('');
      setNotes('');
      setSelectedItems([]);
      await Promise.all([loadWhatsAppOrders(), fetchProducts()]);
    } catch (error) {
      setErr(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">WhatsApp Orders</h1>
        <p className="text-sm text-slate-500">
          Record orders received via WhatsApp chat (with duplicate prevention &amp; automatic stock sync) and track customer WhatsApp orders
        </p>
      </div>

      <form
        onSubmit={handleRecordOrder}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
      >
        <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
          <MessageCircle className="w-4 h-4 text-emerald-600" />
          Record New WhatsApp Order
        </h2>

        {msg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{msg}</span>
          </div>
        )}
        {err && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {err}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Customer Name *"
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
          <input
            type="tel"
            required
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="10-digit Mobile *"
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
          <select
            value={fulfillmentType}
            onChange={(e) => setFulfillmentType(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
          >
            <option value="delivery">Home Delivery</option>
            <option value="pickup">Store Pickup</option>
          </select>
          <input
            type="text"
            value={fullAddress}
            onChange={(e) => setFullAddress(e.target.value)}
            placeholder="Delivery Address (if delivery)"
            className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="WhatsApp Note"
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-2 items-center pt-1">
          <select
            value={productPick}
            onChange={(e) => setProductPick(e.target.value)}
            className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
          >
            <option value="">Select product to add...</option>
            {products
              .filter((p) => p.stock > 0)
              .map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} ({p.unit}) — {formatINR(p.price)} [Stock: {p.stock}]
                </option>
              ))}
          </select>
          <input
            type="number"
            min="1"
            value={qtyPick}
            onChange={(e) => setQtyPick(e.target.value)}
            className="w-20 px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
          <button
            type="button"
            onClick={addItemToOrder}
            className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Item
          </button>
        </div>

        {selectedItems.length > 0 && (
          <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs">
            {selectedItems.map((i) => (
              <div key={i.productId} className="flex items-center justify-between">
                <span>
                  {i.name} ({i.unit}) × {i.quantity} = <strong>{formatINR(i.price * i.quantity)}</strong>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedItems((prev) => prev.filter((x) => x.productId !== i.productId))
                  }
                  className="text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
        >
          {submitting ? 'Recording...' : 'Record WhatsApp Order & Deduct Stock'}
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h2 className="font-bold text-slate-900 text-sm">Recorded WhatsApp Orders ({orders.length})</h2>
        {orders.length === 0 ? (
          <p className="text-sm text-slate-500">No WhatsApp orders recorded yet.</p>
        ) : (
          <div className="space-y-2.5">
            {orders.map((o) => (
              <div
                key={o._id}
                className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-slate-900">{o.orderNumber}</span>
                    <OrderStatusBadge status={o.status} />
                  </div>
                  <p className="text-slate-600 mt-0.5">
                    {o.customerName} ({formatIndianPhone(o.customerPhone)}) •{' '}
                    {o.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}
                  </p>
                </div>
                <span className="font-extrabold text-emerald-700 text-sm">
                  {formatINR(o.totalAmount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


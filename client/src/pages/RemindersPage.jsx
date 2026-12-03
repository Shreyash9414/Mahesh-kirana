import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Repeat,
  ShoppingCart,
  Pause,
  Play,
  Trash2,
  Plus,
  Clock,
  Sparkles,
  Edit3,
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useCart } from '../context/CartContext.jsx';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatINR } from '../utils/format.js';

export default function RemindersPage() {
  const navigate = useNavigate();
  const { addItem } = useCart();
  const { products } = useStore();
  const { t } = useLanguage();

  const [reminders, setReminders] = useState([]);
  const [suggested, setSuggested] = useState([]);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [frequency, setFrequency] = useState('weekly');
  const [preferredTime, setPreferredTime] = useState('09:00');
  const [nextReminderDate, setNextReminderDate] = useState('');
  const [email, setEmail] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  const loadReminders = useCallback(async () => {
    try {
      const data = await apiFetch('/api/reminders/my');
      setReminders(data.reminders || []);
      setSuggested(data.suggestedProducts || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReminders();
  }, [loadReminders]);

  const handleCreateOrUpdate = async (e) => {
    e.preventDefault();
    if (!selectedProductId && !editingId) return;
    setSaving(true);
    try {
      if (editingId) {
        await apiFetch(`/api/reminders/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title,
            frequency,
            preferredTime,
            ...(nextReminderDate ? { nextReminderDate } : {}),
            email,
          }),
        });
      } else {
        const chosen = products.find((p) => p._id === selectedProductId);
        await apiFetch('/api/reminders', {
          method: 'POST',
          body: JSON.stringify({
            title: title || `${chosen?.name || 'Grocery'} (${frequency})`,
            items: [{ productId: selectedProductId, quantity: Number(quantity) || 1 }],
            frequency,
            preferredTime,
            ...(nextReminderDate ? { nextReminderDate } : {}),
            email,
          }),
        });
      }
      setEditingId(null);
      setTitle('');
      setSelectedProductId('');
      setQuantity('1');
      setNextReminderDate('');
      await loadReminders();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReorderToCart = (reminder) => {
    let added = 0;
    for (const entry of reminder.items || []) {
      const live = products.find((p) => p._id === entry.product?._id) || entry.product;
      if (live && live.isAvailable && live.stock > 0) {
        addItem(live, entry.quantity || 1);
        added += 1;
      }
    }
    if (added === 0) {
      alert('Items in this reminder are currently out of stock.');
      return;
    }
    navigate('/checkout');
  };

  const handleTogglePause = async (reminder) => {
    const nextStatus = reminder.status === 'active' ? 'paused' : 'active';
    await apiFetch(`/api/reminders/${reminder._id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadReminders();
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this repeat order reminder?')) return;
    await apiFetch(`/api/reminders/${id}`, { method: 'DELETE' });
    await loadReminders();
  };

  const startEdit = (rem) => {
    setEditingId(rem._id);
    setTitle(rem.title);
    setFrequency(rem.frequency);
    setPreferredTime(rem.preferredTime || '09:00');
    setNextReminderDate(rem.nextReminderAt ? rem.nextReminderAt.slice(0, 10) : '');
    setEmail(rem.email || '');
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Repeat Order Reminders</h1>
        <p className="text-sm text-slate-500">
          Schedule weekly, fortnightly, or monthly reminders for regular groceries. Reordering fills your cart with latest prices — we never place orders without your confirmation.
        </p>
      </div>

      {/* Purchase History Suggestions */}
      {suggested.length > 0 && (
        <section className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-700" />
            <h2 className="font-bold text-sm text-emerald-950">
              Suggested from Your Previous Purchases
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {suggested.map((s) => (
              <div
                key={s.product._id}
                className="bg-white rounded-xl border border-emerald-200 p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{s.product.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {s.product.unit} • {formatINR(s.product.price)} • Ordered {s.orderCount}×
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setSelectedProductId(s.product._id);
                    setQuantity(String(s.suggestedQty || 1));
                    setTitle(`${s.product.name} Restock`);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shrink-0 cursor-pointer"
                >
                  + Remind
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Create / Edit Reminder Form */}
      <form
        onSubmit={handleCreateOrUpdate}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
      >
        <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
          <Plus className="w-4 h-4 text-emerald-600" />
          {editingId ? 'Edit Reminder' : 'Create New Repeat Reminder'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {!editingId && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Product *
              </label>
              <select
                required
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="">Choose a grocery item...</option>
                {products.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} ({p.unit}) — {formatINR(p.price)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!editingId && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity</label>
              <input
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Reminder Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Monthly Rice & Atta"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Frequency</label>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value="weekly">Weekly (Every 7 days)</option>
              <option value="fortnightly">Fortnightly (Every 14 days)</option>
              <option value="monthly">Monthly (Every 30 days)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Preferred Date (Optional)
            </label>
            <input
              type="date"
              value={nextReminderDate}
              onChange={(e) => setNextReminderDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Preferred Time
            </label>
            <input
              type="time"
              value={preferredTime}
              onChange={(e) => setPreferredTime(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email for Reminder Alerts (Optional)
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
          >
            {saving ? 'Saving...' : editingId ? 'Update Reminder' : 'Save Repeat Reminder'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setTitle('');
              }}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
            >
              Cancel Edit
            </button>
          )}
        </div>
      </form>

      {/* Reminders List */}
      <div className="space-y-3">
        {loading ? (
          <div className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : reminders.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            <Repeat className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            No repeat order reminders yet.
          </div>
        ) : (
          reminders.map((rem) => {
            const estimatedTotal = (rem.items || []).reduce((sum, i) => {
              const live = products.find((p) => p._id === i.product?._id) || i.product;
              return sum + (live?.price || 0) * i.quantity;
            }, 0);

            return (
              <div
                key={rem._id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{rem.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        rem.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {rem.status === 'active' ? rem.frequency : 'Paused'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {(rem.items || [])
                      .map((i) => {
                        const live = products.find((p) => p._id === i.product?._id) || i.product;
                        return `${live?.name || 'Item'} (${live?.unit || ''}) × ${i.quantity} @ ${formatINR(
                          live?.price || 0
                        )}`;
                      })
                      .join(', ')}
                  </p>
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-600" />
                    Next reminder: {new Date(rem.nextReminderAt).toLocaleString('en-IN')} • Latest total:{' '}
                    <strong>{formatINR(estimatedTotal)}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleReorderToCart(rem)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    {t.reorder}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTogglePause(rem)}
                    className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                    title={rem.status === 'active' ? 'Pause reminder' : 'Resume reminder'}
                  >
                    {rem.status === 'active' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(rem)}
                    className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                    title="Edit reminder"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(rem._id)}
                    className="p-2 rounded-xl border border-slate-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Delete reminder"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}


import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ShoppingBag,
  Plus,
  Minus,
  MessageCircle,
  BellPlus,
  Package,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch, resolveImageUrl } from '../api/client.js';
import { useCart } from '../context/CartContext.jsx';
import { useStore } from '../context/StoreContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { getLocalizedProductDescription, getLocalizedProductName } from '../i18n/translations.js';
import { buildWhatsAppOrderUrl, formatINR, getStockBadge } from '../utils/format.js';
import { StockStatusBadge } from '../components/StatusBadge.jsx';

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { products, settings } = useStore();
  const { items, addItem, updateQuantity } = useCart();
  const { user } = useAuth();
  const { lang, t } = useLanguage();

  const [product, setProduct] = useState(() => products.find((p) => p._id === id) || null);
  const [loading, setLoading] = useState(!product);
  const [reminderSaved, setReminderSaved] = useState('');
  const [frequency, setFrequency] = useState('weekly');
  const [creatingReminder, setCreatingReminder] = useState(false);

  useEffect(() => {
    const live = products.find((p) => p._id === id);
    if (live) {
      setProduct(live);
      setLoading(false);
    } else {
      apiFetch(`/api/products/${id}`)
        .then((d) => setProduct(d.product))
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [id, products]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="h-72 rounded-3xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-center space-y-2">
        <p className="font-bold text-slate-800">Product not found.</p>
        <Link to="/" className="text-emerald-700 underline text-sm">
          Back to store
        </Link>
      </div>
    );
  }

  const badge = getStockBadge(product);
  const cartItem = items.find((i) => i.productId === product._id);
  const qtyInCart = cartItem?.quantity || 0;
  const imgSrc = resolveImageUrl(product.imageUrl);
  const displayName = getLocalizedProductName(product, lang);
  const displayDesc = getLocalizedProductDescription(product, lang);

  const whatsappUrl = buildWhatsAppOrderUrl(
    settings?.whatsappNumber || settings?.contactPhone,
    [{ name: product.name, unit: product.unit, price: product.price, quantity: qtyInCart || 1 }],
    {
      customerName: user?.name || '',
      customerPhone: user?.phone || '',
      addressText: user?.savedAddress?.fullAddress || '',
      deliveryFee: settings?.deliveryFee ?? 20,
    }
  );

  const handleSaveReminder = async () => {
    if (!user) {
      navigate('/login', { state: { from: `/product/${product._id}` } });
      return;
    }
    setCreatingReminder(true);
    setReminderSaved('');
    try {
      await apiFetch('/api/reminders', {
        method: 'POST',
        body: JSON.stringify({
          title: `${product.name} (${frequency})`,
          items: [{ productId: product._id, quantity: qtyInCart || 1 }],
          frequency,
          preferredTime: '09:00',
        }),
      });
      setReminderSaved(`Added ${frequency} repeat reminder for ${product.name}.`);
    } catch (err) {
      alert(err.message);
    } finally {
      setCreatingReminder(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-emerald-700"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to {t.storeName}
      </Link>

      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="aspect-square rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center p-6">
          {imgSrc ? (
            <img
              src={imgSrc}
              alt={displayName}
              className={`w-full h-full object-contain rounded-xl ${
                !badge.available ? 'opacity-50 grayscale' : ''
              }`}
            />
          ) : (
            <Package className="w-16 h-16 text-slate-300" />
          )}
        </div>

        <div className="flex flex-col justify-between space-y-5">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                {t.categories[product.category] || product.category}
              </span>
              <StockStatusBadge
                badge={{ ...badge, label: t.stock[badge.label] || badge.label }}
              />
            </div>

            <h1 className="text-2xl font-extrabold text-slate-900">{displayName}</h1>
            {displayName !== product.name && (
              <p className="text-xs text-slate-500">{product.name}</p>
            )}
            <p className="text-sm font-semibold text-slate-500">{product.unit}</p>

            <div className="flex items-baseline gap-2.5 pt-1">
              <span className="text-3xl font-extrabold text-slate-900">
                {formatINR(product.price)}
              </span>
              {product.mrp && product.mrp > product.price && (
                <>
                  <span className="text-base text-slate-400 line-through">
                    {formatINR(product.mrp)}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                    SAVE {formatINR(product.mrp - product.price)}
                  </span>
                </>
              )}
            </div>

            {displayDesc && <p className="text-sm text-slate-600 pt-2">{displayDesc}</p>}
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="flex flex-wrap gap-3">
              {!badge.available ? (
                <button
                  type="button"
                  disabled
                  className="flex-1 py-3 px-4 rounded-xl bg-slate-100 text-slate-400 font-bold text-sm cursor-not-allowed"
                >
                  {t.unavailable}
                </button>
              ) : qtyInCart === 0 ? (
                <button
                  type="button"
                  onClick={() => addItem(product, 1)}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-700 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  {t.add}
                </button>
              ) : (
                <div className="inline-flex items-center rounded-xl bg-emerald-600 text-white overflow-hidden">
                  <button
                    type="button"
                    onClick={() => updateQuantity(product._id, qtyInCart - 1)}
                    className="px-4 py-3 hover:bg-emerald-700 cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-4 font-bold">{qtyInCart}</span>
                  <button
                    type="button"
                    onClick={() => updateQuantity(product._id, qtyInCart + 1)}
                    disabled={qtyInCart >= product.stock}
                    className="px-4 py-3 hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              )}

              {whatsappUrl && badge.available && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 font-bold text-sm hover:bg-emerald-100"
                >
                  <MessageCircle className="w-4 h-4" />
                  {t.orderOnWhatsApp}
                </a>
              )}
            </div>

            {/* Repeat Order Reminder */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <BellPlus className="w-4 h-4 text-emerald-600" />
                {t.markRegular}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                >
                  <option value="weekly">Weekly</option>
                  <option value="fortnightly">Fortnightly</option>
                  <option value="monthly">Monthly</option>
                </select>
                <button
                  type="button"
                  disabled={creatingReminder}
                  onClick={handleSaveReminder}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
                >
                  {creatingReminder ? 'Saving...' : 'Save Reminder'}
                </button>
                <Link to="/reminders" className="text-xs font-semibold text-emerald-700 hover:underline">
                  Manage Reminders &rarr;
                </Link>
              </div>
              {reminderSaved && (
                <p className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {reminderSaved}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


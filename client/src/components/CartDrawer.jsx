import { X, Plus, Minus, Trash2, ShoppingCart, ArrowRight, MessageCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import { useStore } from '../context/StoreContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { resolveImageUrl } from '../api/client.js';
import { buildWhatsAppOrderUrl, formatINR } from '../utils/format.js';

export default function CartDrawer() {
  const { items, subtotal, isDrawerOpen, setIsDrawerOpen, updateQuantity, removeItem } = useCart();
  const { settings } = useStore();
  const { user } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  if (!isDrawerOpen) return null;

  const fee =
    items.length === 0
      ? 0
      : settings?.freeDeliveryAbove > 0 && subtotal >= settings.freeDeliveryAbove
      ? 0
      : Number(settings?.deliveryFee ?? 20);
  const grandTotal = subtotal + fee;

  const whatsappUrl = buildWhatsAppOrderUrl(
    settings?.whatsappNumber || settings?.contactPhone,
    items,
    {
      customerName: user?.name || '',
      customerPhone: user?.phone || '',
      addressText: user?.savedAddress?.fullAddress || '',
      deliveryFee: fee,
      totalAmount: grandTotal,
    }
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
      <div className="bg-white w-full max-w-md h-full flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-5 h-5 text-emerald-600" />
            <h2 className="text-lg font-bold text-slate-900">{t.yourBasket}</h2>
          </div>
          <button
            type="button"
            onClick={() => setIsDrawerOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6">
              <div className="w-16 h-16 rounded-full bg-emerald-50 flex items-center justify-center mb-3">
                <ShoppingCart className="w-8 h-8 text-emerald-600" />
              </div>
              <p className="font-semibold text-slate-900">Your grocery basket is empty</p>
              <p className="text-sm text-slate-500 mt-1">
                Add fresh groceries, dairy, snacks, and household essentials from Mahesh Kirana.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.productId}
                className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-white"
              >
                <div className="w-16 h-16 rounded-lg bg-slate-50 shrink-0 overflow-hidden flex items-center justify-center">
                  {item.imageUrl ? (
                    <img
                      src={resolveImageUrl(item.imageUrl)}
                      alt={item.name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <ShoppingCart className="w-6 h-6 text-slate-300" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm text-slate-900 truncate">{item.name}</p>
                  <p className="text-xs text-slate-500">
                    {item.unit} • {formatINR(item.price)}
                  </p>
                  <div className="flex items-center justify-between mt-2">
                    <div className="inline-flex items-center rounded-lg border border-emerald-200 bg-emerald-50">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                        className="p-1.5 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-bold text-emerald-900">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                        disabled={item.quantity >= item.stock}
                        className="p-1.5 text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {formatINR(item.price * item.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeItem(item.productId)}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-slate-200 p-4 bg-slate-50 space-y-3">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>{t.subtotal}</span>
                <span>{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{t.deliveryFee}</span>
                <span>{fee === 0 ? 'FREE' : formatINR(fee)}</span>
              </div>
              <div className="flex justify-between font-bold text-base text-slate-900 pt-1.5 border-t border-slate-200">
                <span>{t.totalAmount}</span>
                <span>{formatINR(grandTotal)}</span>
              </div>
              {settings?.minOrderValue > 0 && subtotal < settings.minOrderValue && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  Add {formatINR(settings.minOrderValue - subtotal)} more for home delivery (min order{' '}
                  {formatINR(settings.minOrderValue)}), or choose In-Store Pickup.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setIsDrawerOpen(false);
                navigate('/checkout');
              }}
              className="w-full py-3 px-4 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 flex items-center justify-center gap-2 cursor-pointer"
            >
              {t.checkout}
              <ArrowRight className="w-4 h-4" />
            </button>

            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full py-2.5 px-4 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 font-semibold text-sm hover:bg-emerald-100 flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                {t.orderOnWhatsApp}
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

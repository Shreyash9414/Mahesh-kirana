import { Link } from 'react-router-dom';
import { Plus, Minus, ShoppingBag, Package } from 'lucide-react';
import { resolveImageUrl } from '../api/client.js';
import { useCart } from '../context/CartContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { getLocalizedProductName } from '../i18n/translations.js';
import { formatINR, getStockBadge } from '../utils/format.js';
import { StockStatusBadge } from './StatusBadge.jsx';

export default function ProductCard({ product }) {
  const { items, addItem, updateQuantity } = useCart();
  const { lang, t } = useLanguage();
  const badge = getStockBadge(product);
  const cartItem = items.find((i) => i.productId === product._id);
  const qtyInCart = cartItem?.quantity || 0;
  const imgSrc = resolveImageUrl(product.imageUrl);

  const hasNearExpiryDeal =
    typeof product.activeDiscountPrice === 'number' && product.activeDiscountPrice < product.price;
  const displayPrice = hasNearExpiryDeal ? product.activeDiscountPrice : product.price;
  const strikePrice = hasNearExpiryDeal
    ? product.price
    : product.mrp && product.mrp > product.price
    ? product.mrp
    : null;
  const hasDiscount = Boolean(strikePrice);
  const displayName = getLocalizedProductName(product, lang);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs hover:shadow-md transition-shadow flex flex-col overflow-hidden">
      <Link
        to={`/product/${product._id}`}
        className="relative aspect-square bg-slate-50 flex items-center justify-center overflow-hidden p-3"
      >
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={displayName}
            className={`w-full h-full object-contain rounded-xl transition-transform duration-200 ${
              badge.available ? 'hover:scale-105' : 'opacity-60 grayscale'
            }`}
            loading="lazy"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-slate-300">
            <Package className="w-12 h-12" />
            <span className="text-xs mt-1 text-slate-400">No photo</span>
          </div>
        )}
        <div className="absolute top-2.5 left-2.5">
          <StockStatusBadge
            badge={{ ...badge, label: t.stock[badge.label] || badge.label }}
          />
        </div>
        {hasDiscount && (
          <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold shadow-xs">
            {hasNearExpiryDeal
              ? `${product.activeDiscountPercent}% OFF`
              : `SAVE ${formatINR(strikePrice - displayPrice)}`}
          </div>
        )}
      </Link>

      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
        <Link to={`/product/${product._id}`} className="block">
          <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-700">
            {t.categories[product.category] || product.category}
          </p>
          <h3 className="font-semibold text-slate-900 text-sm sm:text-base line-clamp-2 mt-0.5 leading-snug hover:text-emerald-700">
            {displayName}
          </h3>
          <p className="text-xs text-slate-500 mt-1">{product.unit}</p>
        </Link>

        <div className="flex items-center justify-between gap-2 pt-1">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-base font-bold text-slate-900">{formatINR(displayPrice)}</span>
              {strikePrice && (
                <span className="text-xs text-slate-400 line-through">{formatINR(strikePrice)}</span>
              )}
            </div>
            {badge.available && badge.label === 'Low Stock' && (
              <p className="text-[11px] text-amber-700 font-medium">
                Only {product.stock} left
              </p>
            )}
          </div>

          {!badge.available ? (
            <button
              type="button"
              disabled
              className="px-3 py-2 rounded-xl bg-slate-100 text-slate-400 text-xs font-semibold cursor-not-allowed border border-slate-200"
            >
              {t.unavailable}
            </button>
          ) : qtyInCart === 0 ? (
            <button
              type="button"
              onClick={() => addItem(product, 1)}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 active:scale-95 transition cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              {t.add}
            </button>
          ) : (
            <div className="inline-flex items-center rounded-xl bg-emerald-600 text-white overflow-hidden">
              <button
                type="button"
                onClick={() => updateQuantity(product._id, qtyInCart - 1)}
                className="p-2 hover:bg-emerald-700 cursor-pointer"
                aria-label="Decrease quantity"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2.5 text-sm font-bold min-w-[24px] text-center">{qtyInCart}</span>
              <button
                type="button"
                onClick={() => updateQuantity(product._id, qtyInCart + 1)}
                disabled={qtyInCart >= product.stock}
                className="p-2 hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                aria-label="Increase quantity"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

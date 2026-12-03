import { useMemo, useRef, useState } from 'react';
import {
  Search,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
  ShoppingBasket,
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Mic,
  MicOff,
  ShoppingBag,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { apiFetch } from '../api/client.js';
import {
  CATEGORIES,
  buildWhatsAppOrderUrl,
  formatINR,
  formatIndianPhone,
  matchesMultilingualSearch,
} from '../utils/format.js';
import { getLocalizedProductName } from '../i18n/translations.js';
import ProductCard from '../components/ProductCard.jsx';
import LocationPickerModal from '../components/LocationPickerModal.jsx';

const SPEECH_LANG_MAP = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
};

export default function HomePage() {
  const {
    products,
    settings,
    loadingStore,
    customerLocation,
    deliveryCheck,
    detectCurrentLocation,
    locationStatus,
    locationError,
  } = useStore();
  const { items: cartItems, addItem } = useCart();
  const { lang, t } = useLanguage();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [locModalOpen, setLocModalOpen] = useState(false);

  // Voice ordering state
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState(lang);
  const [voiceResult, setVoiceResult] = useState(null); // { logId, transcript, matches }
  const [voiceError, setVoiceError] = useState('');
  const recognitionRef = useRef(null);

  const featuredProducts = useMemo(
    () => products.filter((p) => p.isFeatured && p.isAvailable && p.stock > 0),
    [products]
  );

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (onlyInStock && (!p.isAvailable || p.stock <= 0)) return false;
      if (search.trim() && !matchesMultilingualSearch(p, search)) return false;
      return true;
    });
  }, [products, selectedCategory, onlyInStock, search]);

  const whatsappUrl = buildWhatsAppOrderUrl(
    settings?.whatsappNumber || settings?.contactPhone,
    cartItems
  );

  const handleVoiceSearch = () => {
    setVoiceError('');
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceError(t.voiceUnsupported);
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = SPEECH_LANG_MAP[voiceLang] || SPEECH_LANG_MAP[lang] || 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    setListening(true);

    recognition.onresult = async (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (!transcript.trim()) return;
      setSearch(transcript);
      try {
        const parsed = await apiFetch('/api/voice/parse', {
          method: 'POST',
          body: JSON.stringify({
            transcript,
            language: voiceLang || lang,
          }),
        });
        setVoiceResult(parsed);
      } catch {
        // Text search fallback already active via setSearch(transcript)
      }
    };

    recognition.onerror = () => {
      setListening(false);
      setVoiceError('Could not hear clearly. Please try again or type in the search box.');
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognition.start();
  };

  const handleConfirmAddVoiceMatches = async () => {
    if (!voiceResult?.matches?.length) return;
    let added = 0;
    for (const match of voiceResult.matches) {
      if (match.product?.isAvailable && match.product?.stock > 0) {
        addItem(match.product, match.suggestedQuantity || 1);
        added += 1;
      }
    }
    if (added > 0 && voiceResult.logId) {
      apiFetch(`/api/voice/${voiceResult.logId}/added`, {
        method: 'PATCH',
        body: JSON.stringify({ count: added }),
      }).catch(() => {});
    }
    setVoiceResult(null);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-8">
      {/* Store Hero Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-emerald-700 via-emerald-600 to-teal-700 text-white p-6 sm:p-8 shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold backdrop-blur-xs">
              <MapPin className="w-3.5 h-3.5" />
              Local Grocery Delivery within {settings?.deliveryRadiusKm || 3} km
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
              {t.storeName}
            </h1>
            <p className="text-emerald-50 text-sm sm:text-base">{t.tagline}</p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setLocModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-emerald-800 text-sm font-bold hover:bg-emerald-50 shadow-xs cursor-pointer"
              >
                <MapPin className="w-4 h-4" />
                {customerLocation ? 'Update Delivery Location' : 'Check Delivery Availability'}
              </button>

              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-900/40 hover:bg-emerald-900/60 border border-white/25 text-white text-sm font-semibold"
                >
                  <MessageCircle className="w-4 h-4" />
                  {t.orderOnWhatsApp}
                </a>
              )}

              {settings?.contactPhone && (
                <a
                  href={`tel:+91${settings.contactPhone}`}
                  className="inline-flex items-center gap-1.5 text-sm text-emerald-50 hover:text-white font-medium"
                >
                  <Phone className="w-4 h-4" />
                  {formatIndianPhone(settings.contactPhone)}
                </a>
              )}
            </div>
          </div>

          <div className="bg-white/10 border border-white/20 rounded-2xl p-4 sm:p-5 backdrop-blur-xs min-w-[240px] space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-emerald-100">Delivery Radius</span>
              <span className="font-bold">{settings?.deliveryRadiusKm || 3} km only</span>
            </div>
            <div className="flex justify-between">
              <span className="text-emerald-100">{t.deliveryFee}</span>
              <span className="font-bold">{formatINR(settings?.deliveryFee ?? 20)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-emerald-100">Min. Order (Delivery)</span>
              <span className="font-bold">{formatINR(settings?.minOrderValue ?? 100)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-emerald-100">{t.storePickup}</span>
              <span className="font-bold text-emerald-200">FREE</span>
            </div>
          </div>
        </div>
      </section>

      {/* Location Detection Status & Eligibility Banner */}
      {locationStatus === 'detecting' && (
        <div className="rounded-2xl p-4 border border-emerald-200 bg-emerald-50 text-emerald-900 text-sm flex items-center gap-2.5">
          <RefreshCw className="w-4 h-4 animate-spin text-emerald-700 shrink-0" />
          <span>Detecting your location to check {settings?.deliveryRadiusKm || 3} km delivery availability...</span>
        </div>
      )}

      {(locationStatus === 'denied' || locationStatus === 'error') && locationError && !deliveryCheck && (
        <div className="rounded-2xl p-4 border border-amber-200 bg-amber-50 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm">
            <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Location Access Needed for Home Delivery</p>
              <p className="text-xs text-amber-900 mt-0.5">{locationError}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={detectCurrentLocation}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-700 text-white text-xs font-bold hover:bg-amber-800 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Location Detection
            </button>
            <button
              type="button"
              onClick={() => setLocModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 text-xs font-bold hover:bg-amber-100 cursor-pointer"
            >
              Enter Delivery Address
            </button>
          </div>
        </div>
      )}

      {deliveryCheck && (
        <div
          className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            deliveryCheck.eligible
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-2.5 text-sm">
            {deliveryCheck.eligible ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-bold">
                {deliveryCheck.eligible
                  ? t.deliveryAvailable
                  : deliveryCheck.locationConfigured
                  ? t.deliveryUnavailable
                  : deliveryCheck.message}
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs mt-1 opacity-90">
                {deliveryCheck.distanceKm !== null && (
                  <span>Distance from shop: {deliveryCheck.distanceKm} km</span>
                )}
                {deliveryCheck.eligible && deliveryCheck.estimatedDeliveryTime && (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                    <Clock className="w-3.5 h-3.5" />
                    Estimated delivery: {deliveryCheck.estimatedDeliveryTime}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={detectCurrentLocation}
              className="text-xs font-bold px-3 py-1.5 rounded-lg bg-white/80 border border-current/20 hover:bg-white cursor-pointer"
            >
              Retry GPS
            </button>
            <button
              type="button"
              onClick={() => setLocModalOpen(true)}
              className="text-xs font-bold underline cursor-pointer"
            >
              Change Address
            </button>
          </div>
        </div>
      )}

      {/* Search Bar with Multilingual Voice Ordering + Category Filters */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 flex items-center bg-white border border-slate-200 rounded-2xl shadow-xs focus-within:ring-2 focus-within:ring-emerald-500">
            <Search className="w-5 h-5 text-slate-400 ml-3.5 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="flex-1 px-3 py-3 text-sm bg-transparent focus:outline-none"
            />
            <select
              value={voiceLang}
              onChange={(e) => setVoiceLang(e.target.value)}
              className="text-xs font-semibold text-slate-600 bg-slate-50 border-l border-slate-200 px-2 py-2 focus:outline-none"
              aria-label="Voice language"
            >
              <option value="en">EN</option>
              <option value="hi">हिन्दी</option>
              <option value="mr">मराठी</option>
            </select>
            <button
              type="button"
              onClick={handleVoiceSearch}
              className={`m-1.5 p-2.5 rounded-xl transition cursor-pointer ${
                listening
                  ? 'bg-rose-600 text-white animate-pulse'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
              title="Voice Search (Marathi, Hindi, English)"
              aria-label="Voice Search"
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-white border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer select-none shadow-xs">
            <input
              type="checkbox"
              checked={onlyInStock}
              onChange={(e) => setOnlyInStock(e.target.checked)}
              className="rounded text-emerald-600 focus:ring-emerald-500"
            />
            {t.inStockOnly}
          </label>
        </div>

        {listening && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-semibold">
            {t.voiceListening}
          </div>
        )}

        {voiceError && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
            {voiceError}
          </div>
        )}

        {/* Voice Recognition Preview & Confirmation before adding to Cart */}
        {voiceResult && (
          <div className="p-4 rounded-2xl bg-white border-2 border-emerald-500 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase text-emerald-700">{t.voiceRecognized}</p>
                <p className="text-base font-extrabold text-slate-900">
                  &ldquo;{voiceResult.transcript}&rdquo;
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVoiceResult(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {voiceResult.matches?.length > 0 ? (
              <>
                <div className="space-y-2">
                  {voiceResult.matches.map((m, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                    >
                      <div>
                        <p className="font-bold text-slate-900">
                          {getLocalizedProductName(m.product, lang)} ({m.product.unit})
                        </p>
                        <p className="text-xs text-slate-500">
                          Matched: &ldquo;{m.rawPhrase}&rdquo; • Qty: {m.suggestedQuantity} •{' '}
                          {formatINR(m.product.price)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!m.product.isAvailable || m.product.stock <= 0}
                        onClick={() => addItem(m.product, m.suggestedQuantity || 1)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 cursor-pointer"
                      >
                        {m.product.isAvailable && m.product.stock > 0 ? t.add : t.unavailable}
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmAddVoiceMatches}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    Confirm &amp; Add All Matched to Cart
                  </button>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-600">
                No exact voice matches found. Showing search results below for &ldquo;{voiceResult.transcript}&rdquo;.
              </p>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {['All', ...CATEGORIES].map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50'
                }`}
              >
                {t.categories[cat] || cat}
              </button>
            );
          })}
        </div>
      </section>

      {/* Featured Products */}
      {selectedCategory === 'All' && !search.trim() && featuredProducts.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-600" />
            <h2 className="text-xl font-bold text-slate-900">{t.featuredEssentials}</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {featuredProducts.slice(0, 5).map((product) => (
              <ProductCard key={`feat-${product._id}`} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* Main Product Catalog */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">
            {selectedCategory === 'All'
              ? t.allProducts
              : t.categories[selectedCategory] || selectedCategory}
          </h2>
          <span className="text-xs font-medium text-slate-500">
            {filteredProducts.length} item{filteredProducts.length === 1 ? '' : 's'}
          </span>
        </div>

        {loadingStore ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div key={idx} className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2">
            <ShoppingBasket className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="font-semibold text-slate-800">No products found</p>
            <p className="text-sm text-slate-500">
              {products.length === 0
                ? 'The store owner has not added products yet. Please check back shortly.'
                : 'Try clearing your search or choosing another category.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {filteredProducts.map((product) => (
              <ProductCard key={product._id} product={product} />
            ))}
          </div>
        )}
      </section>

      <LocationPickerModal isOpen={locModalOpen} onClose={() => setLocModalOpen(false)} />
    </div>
  );
}

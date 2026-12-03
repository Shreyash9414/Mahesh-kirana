import { Phone, MessageCircle, MapPin, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { buildWhatsAppOrderUrl, formatIndianPhone } from '../utils/format.js';

export default function Footer() {
  const { settings } = useStore();
  const { t } = useLanguage();
  const whatsappUrl = buildWhatsAppOrderUrl(settings?.whatsappNumber || settings?.contactPhone);

  return (
    <footer className="bg-white border-t border-slate-200 mt-14 print:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-3 gap-8">
        <div>
          <h3 className="text-lg font-bold text-slate-900">{t.storeName}</h3>
          <p className="text-sm text-slate-600 mt-2">{t.tagline}</p>
          <p className="text-xs text-emerald-700 font-semibold mt-3">
            Local delivery available within {settings?.deliveryRadiusKm || 3} km of our shop.
          </p>
        </div>

        <div className="space-y-2.5 text-sm text-slate-600">
          <h4 className="font-semibold text-slate-900">{t.storeContactHours}</h4>
          {settings?.shopLocation?.addressText && (
            <p className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                {settings.shopLocation.addressText}
                {settings.shopLocation.landmark ? ` (${settings.shopLocation.landmark})` : ''}
              </span>
            </p>
          )}
          <p className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{settings?.openingHours || '7:00 AM – 10:00 PM'}</span>
          </p>
          {settings?.contactPhone && (
            <p className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-emerald-600 shrink-0" />
              <a href={`tel:+91${settings.contactPhone}`} className="hover:text-emerald-700 font-medium">
                {formatIndianPhone(settings.contactPhone)}
              </a>
            </p>
          )}
        </div>

        <div className="space-y-3">
          <h4 className="font-semibold text-slate-900 text-sm">{t.quickActions}</h4>
          <div className="flex flex-wrap gap-2">
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
              >
                <MessageCircle className="w-4 h-4" />
                {t.orderOnWhatsApp}
              </a>
            )}
            <Link
              to="/admin/login"
              className="inline-flex items-center px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50"
            >
              {t.ownerDashboard}
            </Link>
          </div>
        </div>
      </div>
      <div className="border-t border-slate-100 py-4 text-center text-xs text-slate-400">
        &copy; {new Date().getFullYear()} Mahesh Kirana and General Store. Local Fresh Groceries.
      </div>
    </footer>
  );
}


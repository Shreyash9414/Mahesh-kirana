import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  MapPin,
  ShoppingCart,
  User,
  LogOut,
  ClipboardList,
  ShieldCheck,
  Menu,
  X,
  Bell,
  Repeat,
  BookOpen,
  Truck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useStore } from '../context/StoreContext.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { LANGUAGES } from '../i18n/translations.js';
import LocationPickerModal from './LocationPickerModal.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { totalItems, setIsDrawerOpen } = useCart();
  const { settings, customerLocation, deliveryCheck, locationStatus } = useStore();
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();
  const { lang, setLang, t } = useLanguage();
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
          {/* Brand Logo */}
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-xs">
              <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 10h14l-1.5 9h-11L5 10z" strokeLinejoin="round" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3" strokeLinecap="round" />
                <path d="M12 13v3" strokeLinecap="round" />
              </svg>
            </div>
            <div className="leading-tight">
              <span className="font-extrabold text-slate-900 text-sm sm:text-base block">
                Mahesh Kirana
              </span>
              <span className="text-[11px] font-medium text-emerald-700 block">
                &amp; General Store
              </span>
            </div>
          </Link>

          {/* Delivery Location Pill */}
          <button
            type="button"
            onClick={() => setLocModalOpen(true)}
            className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-200 transition text-left max-w-[230px] cursor-pointer"
          >
            <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-500 leading-none">
                {locationStatus === 'detecting'
                  ? 'Detecting location...'
                  : deliveryCheck?.eligible
                  ? `Delivery Available (${deliveryCheck.distanceKm} km)`
                  : deliveryCheck && deliveryCheck.locationConfigured
                  ? `Outside ${settings?.deliveryRadiusKm || 3} km`
                  : `Check ${settings?.deliveryRadiusKm || 3} km Delivery`}
              </p>
              <p className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                {customerLocation?.label || 'Set delivery location'}
              </p>
            </div>
          </button>

          {/* Language Selector (Desktop) */}
          <div className="hidden md:flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLang(l.code)}
                className={`px-2 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  lang === l.code
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-emerald-700'
                }`}
                title={l.fullName}
              >
                {l.label}
              </button>
            ))}
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLocModalOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
              title="Set location"
            >
              <MapPin className="w-5 h-5" />
            </button>

            {user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer"
                  aria-label="Notifications"
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-xl z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900">Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-xs text-slate-500 text-center">
                          No notifications yet.
                        </p>
                      ) : (
                        notifications.slice(0, 12).map((n) => (
                          <button
                            key={n._id}
                            type="button"
                            onClick={() => {
                              if (!n.isRead) markRead(n._id);
                              setNotifOpen(false);
                              if (n.stage === 'reminder') navigate('/reminders');
                              else if (n.stage === 'udhaar') navigate('/udhaar');
                              else if (n.url) navigate(n.url);
                              else
                                navigate(
                                  ['admin', 'operator'].includes(user.role)
                                    ? '/admin/orders'
                                    : `/orders/${n.order}`
                                );
                            }}
                            className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition cursor-pointer ${
                              n.isRead ? 'bg-white' : 'bg-emerald-50/50'
                            }`}
                          >
                            <p className="text-xs font-bold text-slate-900">{n.title}</p>
                            <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>
                            <p className="text-[10px] text-slate-400 mt-1">
                              {new Date(n.createdAt).toLocaleString('en-IN')}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="hidden md:flex items-center gap-1">
              {user ? (
                <>
                  {['admin', 'operator'].includes(user.role) && (
                    <Link
                      to="/admin"
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 border border-emerald-200"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {t.ownerDashboard}
                    </Link>
                  )}
                  {user.role === 'delivery' && (
                    <Link
                      to="/delivery"
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-sky-50 text-sky-800 text-xs font-semibold hover:bg-sky-100 border border-sky-200"
                    >
                      <Truck className="w-4 h-4" />
                      Delivery Portal
                    </Link>
                  )}
                  <Link
                    to="/reminders"
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-slate-700 hover:bg-slate-100 text-xs font-semibold"
                  >
                    <Repeat className="w-3.5 h-3.5 text-emerald-600" />
                    {t.reminders}
                  </Link>
                  <Link
                    to="/udhaar"
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-slate-700 hover:bg-slate-100 text-xs font-semibold"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
                    {t.udhaar}
                  </Link>
                  <Link
                    to="/orders"
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-slate-700 hover:bg-slate-100 text-xs font-semibold"
                  >
                    <ClipboardList className="w-3.5 h-3.5 text-emerald-600" />
                    {t.myOrders}
                  </Link>
                  <div className="flex items-center gap-1.5 pl-1.5 border-l border-slate-200">
                    <Link
                      to="/profile"
                      className="text-xs font-semibold text-slate-700 hover:text-emerald-700 max-w-[95px] truncate"
                      title="Profile & Saved Address"
                    >
                      {user.name}
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        logout();
                        navigate('/');
                      }}
                      className="p-2 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title={t.logout}
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 text-sm font-semibold"
                  >
                    <User className="w-4 h-4 text-emerald-600" />
                    {t.login}
                  </Link>
                  <Link
                    to="/admin/login"
                    className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold"
                  >
                    {t.ownerLogin}
                  </Link>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-xs cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
              <span className="hidden sm:inline">{t.cart}</span>
              <span className="px-1.5 py-0.5 text-xs rounded-md bg-white text-emerald-700 font-bold">
                {totalItems}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-xl border border-slate-200 text-slate-700"
              aria-label="Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-500">Language:</span>
              <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                {LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => setLang(l.code)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      lang === l.code ? 'bg-emerald-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    {l.fullName}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setLocModalOpen(true);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 text-emerald-800 text-sm font-medium"
            >
              <MapPin className="w-4 h-4" />
              {customerLocation?.label || 'Set Delivery Location'}
            </button>
            {user ? (
              <>
                <Link
                  to="/orders"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 text-sm font-medium"
                >
                  {t.myOrders} ({user.name})
                </Link>
                <Link
                  to="/reminders"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 text-sm font-medium"
                >
                  {t.reminders}
                </Link>
                <Link
                  to="/udhaar"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 text-sm font-medium"
                >
                  {t.udhaar}
                </Link>
                <Link
                  to="/profile"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 text-sm font-medium"
                >
                  {t.profile}
                </Link>
                {user.role === 'admin' && (
                  <Link
                    to="/admin"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
                  >
                    {t.ownerDashboard}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    setMobileMenuOpen(false);
                    navigate('/');
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 text-sm font-medium"
                >
                  {t.logout}
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 text-sm font-semibold"
                >
                  {t.login}
                </Link>
                <Link
                  to="/admin/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-sm font-medium"
                >
                  {t.ownerLogin}
                </Link>
              </>
            )}
          </div>
        )}
      </header>

      <LocationPickerModal isOpen={locModalOpen} onClose={() => setLocModalOpen(false)} />
    </>
  );
}

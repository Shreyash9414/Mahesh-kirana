import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import { AuthProvider } from './context/AuthContext.jsx';
import { StoreProvider } from './context/StoreContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import { LanguageProvider } from './context/LanguageContext.jsx';
import { NotificationProvider, useNotifications } from './context/NotificationContext.jsx';

import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import CartDrawer from './components/CartDrawer.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';

import HomePage from './pages/HomePage.jsx';
import ProductDetailPage from './pages/ProductDetailPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import CartCheckoutPage from './pages/CartCheckoutPage.jsx';
import OrdersPage from './pages/OrdersPage.jsx';
import OrderDetailPage from './pages/OrderDetailPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import RemindersPage from './pages/RemindersPage.jsx';
import UdhaarPage from './pages/UdhaarPage.jsx';
import { UnsubscribePage } from './pages/UnsubscribePage.jsx';
import AdminLoginPage from './pages/AdminLoginPage.jsx';

import AdminLayout from './pages/admin/AdminLayout.jsx';
import AdminOverviewPage from './pages/admin/AdminOverviewPage.jsx';
import AdminProductsPage from './pages/admin/AdminProductsPage.jsx';
import AdminPhysicalSalePage from './pages/admin/AdminPhysicalSalePage.jsx';
import AdminOrdersPage from './pages/admin/AdminOrdersPage.jsx';
import AdminInventoryHistoryPage from './pages/admin/AdminInventoryHistoryPage.jsx';
import AdminSettingsPage from './pages/admin/AdminSettingsPage.jsx';
import AdminWhatsAppOrdersPage from './pages/admin/AdminWhatsAppOrdersPage.jsx';
import AdminVoiceAnalyticsPage from './pages/admin/AdminVoiceAnalyticsPage.jsx';
import AdminRemindersPage from './pages/admin/AdminRemindersPage.jsx';
import AdminTranslationsPage from './pages/admin/AdminTranslationsPage.jsx';
import AdminUdhaarPage from './pages/admin/AdminUdhaarPage.jsx';
import AdminPickupPage from './pages/admin/AdminPickupPage.jsx';
import { AdminMessagesPage } from './pages/admin/AdminMessagesPage.jsx';
import { AdminExpiryPage } from './pages/admin/AdminExpiryPage.jsx';
import { AdminDeliveryPersonnelPage } from './pages/admin/AdminDeliveryPersonnelPage.jsx';
import { AdminAnalyticsPage } from './pages/admin/AdminAnalyticsPage.jsx';
import { AdminInsightsPage } from './pages/admin/AdminInsightsPage.jsx';
import { AdminSuppliersPage } from './pages/admin/AdminSuppliersPage.jsx';
import { AdminPurchaseOrdersPage } from './pages/admin/AdminPurchaseOrdersPage.jsx';
import { AdminReportsPage } from './pages/admin/AdminReportsPage.jsx';
import { DeliveryPortalPage } from './pages/DeliveryPortalPage.jsx';

function LiveNotificationToast() {
  const { toast, setToast } = useNotifications();
  if (!toast) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm w-[calc(100%-2rem)] bg-white border border-emerald-300 shadow-xl rounded-2xl p-4 flex items-start gap-3">
      <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
        <Bell className="w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-slate-900">{toast.title}</p>
        <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{toast.message}</p>
        {toast.url && (
          <Link
            to={toast.url}
            onClick={() => setToast(null)}
            className="inline-block text-xs font-bold text-emerald-700 hover:underline mt-1.5"
          >
            View Details &rarr;
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={() => setToast(null)}
        className="text-slate-400 hover:text-slate-700 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <LanguageProvider>
          <StoreProvider>
            <NotificationProvider>
              <CartProvider>
                <div className="min-h-screen flex flex-col bg-slate-50">
                  <Navbar />
                  <CartDrawer />
                  <LiveNotificationToast />
                  <div className="flex-1">
                    <Routes>
                      <Route path="/" element={<HomePage />} />
                      <Route path="/product/:id" element={<ProductDetailPage />} />
                      <Route path="/login" element={<LoginPage />} />
                      <Route path="/register" element={<RegisterPage />} />
                      <Route path="/unsubscribe" element={<UnsubscribePage />} />
                      <Route path="/checkout" element={<CartCheckoutPage />} />
                      <Route
                        path="/orders"
                        element={
                          <ProtectedRoute>
                            <OrdersPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/orders/:id"
                        element={
                          <ProtectedRoute>
                            <OrderDetailPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/profile"
                        element={
                          <ProtectedRoute>
                            <ProfilePage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/reminders"
                        element={
                          <ProtectedRoute>
                            <RemindersPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/udhaar"
                        element={
                          <ProtectedRoute>
                            <UdhaarPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/delivery"
                        element={
                          <ProtectedRoute allowedRoles={['admin', 'operator', 'delivery']}>
                            <DeliveryPortalPage />
                          </ProtectedRoute>
                        }
                      />
                    <Route path="/admin/login" element={<AdminLoginPage />} />
                    <Route
                      path="/admin"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminLayout />
                        </ProtectedRoute>
                      }
                    >
                      <Route index element={<AdminOverviewPage />} />
                      <Route path="products" element={<AdminProductsPage />} />
                      <Route path="expiry" element={<AdminExpiryPage />} />
                      <Route path="physical-sale" element={<AdminPhysicalSalePage />} />
                      <Route path="orders" element={<AdminOrdersPage />} />
                      <Route path="delivery-personnel" element={<AdminDeliveryPersonnelPage />} />
                      <Route path="analytics" element={<AdminAnalyticsPage />} />
                      <Route path="insights" element={<AdminInsightsPage />} />
                      <Route path="suppliers" element={<AdminSuppliersPage />} />
                      <Route path="purchase-orders" element={<AdminPurchaseOrdersPage />} />
                      <Route path="reports" element={<AdminReportsPage />} />
                      <Route path="whatsapp" element={<AdminWhatsAppOrdersPage />} />
                      <Route path="pickup" element={<AdminPickupPage />} />
                      <Route path="udhaar" element={<AdminUdhaarPage />} />
                      <Route path="reminders" element={<AdminRemindersPage />} />
                      <Route path="translations" element={<AdminTranslationsPage />} />
                      <Route path="voice" element={<AdminVoiceAnalyticsPage />} />
                      <Route path="messages" element={<AdminMessagesPage />} />
                      <Route path="history" element={<AdminInventoryHistoryPage />} />
                      <Route path="settings" element={<AdminSettingsPage />} />
                    </Route>
                    </Routes>
                  </div>
                  <Footer />
                </div>
              </CartProvider>
            </NotificationProvider>
          </StoreProvider>
        </LanguageProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { apiFetch, getStoredToken } from '../api/client.js';
import { useAuth } from './AuthContext.jsx';
import {
  isWebPushSupported,
  playOrderAlertSound,
  subscribeBrowserPush,
} from '../utils/notifications.js';

const NotificationContext = createContext(null);
const SOUND_STORAGE_KEY = 'mk_admin_sound_enabled';

function getSocketBaseUrl() {
  const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
  return apiBase || window.location.origin;
}

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toast, setToast] = useState(null);
  const [newOrderAlerts, setNewOrderAlerts] = useState([]);
  const [lastOrderUpdate, setLastOrderUpdate] = useState(null);
  const [pushPermission, setPushPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [soundEnabled, setSoundEnabledState] = useState(() => {
    const saved = localStorage.getItem(SOUND_STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  });

  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const toastTimerRef = useRef(null);

  const setSoundEnabled = (val) => {
    setSoundEnabledState(val);
    localStorage.setItem(SOUND_STORAGE_KEY, String(val));
  };

  const showToast = useCallback((item) => {
    setToast(item);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 6500);
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const data = await apiFetch('/api/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Real-time Socket.IO connection
  useEffect(() => {
    if (!user) {
      setNewOrderAlerts([]);
      return undefined;
    }

    const token = getStoredToken();
    const socket = io(getSocketBaseUrl(), {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    socket.on('order_status_updated', ({ order, notification }) => {
      setLastOrderUpdate({ order, at: Date.now() });
      if (notification) {
        setNotifications((prev) => [notification, ...prev.filter((n) => n._id !== notification._id)]);
        setUnreadCount((c) => c + 1);
        showToast({
          title: notification.title,
          message: notification.message,
          url: `/orders/${order._id}`,
        });
      }
    });

    socket.on('new_order', ({ order, notification }) => {
      setLastOrderUpdate({ order, at: Date.now() });
      if (order) {
        setNewOrderAlerts((prev) => [order, ...prev.filter((o) => o._id !== order._id)]);
      }
      if (notification) {
        setNotifications((prev) => [notification, ...prev.filter((n) => n._id !== notification._id)]);
        setUnreadCount((c) => c + 1);
        showToast({
          title: notification.title,
          message: notification.message,
          url: '/admin/orders',
        });
      }
      if (soundEnabledRef.current) {
        playOrderAlertSound();
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [user, showToast]);

  const markRead = async (id) => {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const enableBrowserNotifications = async () => {
    const res = await subscribeBrowserPush();
    if ('Notification' in window) {
      setPushPermission(Notification.permission);
    }
    return res;
  };

  const dismissOrderAlert = (orderId) => {
    setNewOrderAlerts((prev) => prev.filter((o) => o._id !== orderId));
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        toast,
        setToast,
        newOrderAlerts,
        dismissOrderAlert,
        lastOrderUpdate,
        fetchNotifications,
        markRead,
        markAllRead,
        pushSupported: isWebPushSupported(),
        pushPermission,
        enableBrowserNotifications,
        soundEnabled,
        setSoundEnabled,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationProvider');
  return ctx;
}


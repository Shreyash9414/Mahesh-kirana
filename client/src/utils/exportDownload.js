import { getStoredToken } from '../api/client.js';

export async function downloadAuthExport({ type, format, range = '30d', startDate = '', endDate = '', category = 'All', paymentMethod = 'All' }) {
  const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
  const params = new URLSearchParams({ type, format, range, category, paymentMethod });
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);

  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/api/analytics/export?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error('Failed to generate report export.');
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `mahesh-kirana-${type}-report.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}


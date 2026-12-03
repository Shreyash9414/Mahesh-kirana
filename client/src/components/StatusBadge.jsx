import { ORDER_STATUS_META } from '../utils/format.js';
import { useLanguage } from '../context/LanguageContext.jsx';

export function StockStatusBadge({ badge }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${badge.className}`}
    >
      {badge.label}
    </span>
  );
}

export function OrderStatusBadge({ status }) {
  const { t } = useLanguage();
  const meta = ORDER_STATUS_META[status] || {
    label: status,
    color: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  const label = t?.orderStatuses?.[status] || meta.label;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.color}`}
    >
      {label}
    </span>
  );
}

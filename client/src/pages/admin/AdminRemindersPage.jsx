import { useCallback, useEffect, useState } from 'react';
import { Repeat, Play } from 'lucide-react';
import { apiFetch } from '../../api/client.js';
import { formatIndianPhone } from '../../utils/format.js';

export default function AdminRemindersPage() {
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const loadReminders = useCallback(async () => {
    try {
      const data = await apiFetch('/api/reminders/admin');
      setReminders(data.reminders || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReminders();
  }, [loadReminders]);

  const handleProcessDue = async () => {
    const res = await apiFetch('/api/reminders/process-due', { method: 'POST' });
    setMsg(`Processed ${res.processedCount} due reminder(s) and notified customers.`);
    await loadReminders();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Repeat Order Reminders</h1>
          <p className="text-sm text-slate-500">
            View recurring grocery reminders scheduled by customers
          </p>
        </div>
        <button
          type="button"
          onClick={handleProcessDue}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          Dispatch Due Reminders Now
        </button>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
          {msg}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5">
        {loading ? (
          <p className="text-sm text-slate-500">Loading reminders...</p>
        ) : reminders.length === 0 ? (
          <div className="text-center py-8 text-sm text-slate-500">
            <Repeat className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            No customer reminders scheduled yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2 pr-4">Customer</th>
                  <th className="py-2 pr-4">Title</th>
                  <th className="py-2 pr-4">Items</th>
                  <th className="py-2 pr-4">Frequency</th>
                  <th className="py-2 pr-4">Next Reminder</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reminders.map((r) => (
                  <tr key={r._id}>
                    <td className="py-2.5 pr-4 font-semibold text-slate-900">
                      {r.customer?.name} ({formatIndianPhone(r.customer?.phone)})
                    </td>
                    <td className="py-2.5 pr-4">{r.title}</td>
                    <td className="py-2.5 pr-4 text-slate-600">
                      {(r.items || [])
                        .map((i) => `${i.product?.name || 'Item'} × ${i.quantity}`)
                        .join(', ')}
                    </td>
                    <td className="py-2.5 pr-4 capitalize">{r.frequency}</td>
                    <td className="py-2.5 pr-4">
                      {new Date(r.nextReminderAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 font-bold capitalize text-emerald-700">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}


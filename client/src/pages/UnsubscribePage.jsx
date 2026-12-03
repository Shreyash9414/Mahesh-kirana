import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BellOff, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch } from '../api/client.js';

export function UnsubscribePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState(token ? 'ready' : 'missing');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleUnsubscribe = async () => {
    setSubmitting(true);
    try {
      const data = await apiFetch('/api/sms/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      setStatus('done');
      setMessage(
        data.message ||
          'You have been unsubscribed from promotional SMS messages from Mahesh Kirana and General Store.'
      );
    } catch (err) {
      setStatus('error');
      setMessage(err.message || 'Unable to unsubscribe with this link.');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!token) {
      setStatus('missing');
    }
  }, [token]);

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-2xl border border-emerald-100 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3 text-emerald-700">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50">
            <BellOff className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">SMS Opt-Out</h1>
            <p className="text-xs text-slate-500">Mahesh Kirana and General Store</p>
          </div>
        </div>

        {status === 'ready' && (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-slate-600">
              Click below to stop receiving festival offers, discount alerts, and store announcements via SMS.
              Transactional order updates will continue as normal.
            </p>
            <button
              type="button"
              disabled={submitting}
              onClick={handleUnsubscribe}
              className="w-full rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {submitting ? 'Updating preference...' : 'Unsubscribe from Promotional SMS'}
            </button>
          </div>
        )}

        {status === 'done' && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <p>{message}</p>
            </div>
          </div>
        )}

        {(status === 'error' || status === 'missing') && (
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <p>
                  {message ||
                    'No unsubscribe token found in this link. You can manage your SMS consent anytime from your Profile page.'}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between text-sm">
          <Link to="/profile" className="font-semibold text-emerald-700 hover:underline">
            Manage in Profile
          </Link>
          <Link to="/" className="font-semibold text-slate-600 hover:underline">
            Back to Store
          </Link>
        </div>
      </div>
    </div>
  );
}


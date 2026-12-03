import { useCallback, useEffect, useState } from 'react';
import { BookOpen, AlertCircle, CheckCircle2, Send, Receipt } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatINR } from '../utils/format.js';

export default function UdhaarPage() {
  const { t } = useLanguage();
  const [account, setAccount] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  const [requestType, setRequestType] = useState('payment_confirmation');
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');

  const loadLedger = useCallback(async () => {
    try {
      const data = await apiFetch('/api/udhaar/my');
      setAccount(data.account);
      setTransactions(data.transactions || []);
      setRequests(data.requests || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback('');
    try {
      await apiFetch('/api/udhaar/my/requests', {
        method: 'POST',
        body: JSON.stringify({
          requestType,
          amount: Number(amount) || 0,
          message,
        }),
      });
      setAmount('');
      setMessage('');
      setFeedback('Your request has been sent to Mahesh Kirana owner for verification.');
      await loadLedger();
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Digital Udhaar Ledger</h1>
        <p className="text-sm text-slate-500">
          Private credit &amp; payment history with Mahesh Kirana and General Store (verified by the shop owner)
        </p>
      </div>

      {!account ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-2">
          <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="font-bold text-slate-900">Udhaar Credit Account Not Enabled</p>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Credit is only enabled when explicitly approved by Mahesh Kirana and General Store. Ask the shop owner to activate your Udhaar ledger if needed.
          </p>
        </div>
      ) : (
        <>
          {/* Balance Due Banner */}
          <div
            className={`rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              account.outstandingBalance > 0
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-emerald-50 border-emerald-200 text-emerald-950'
            }`}
          >
            <div>
              <p className="text-xs font-bold uppercase tracking-wide opacity-80">
                {t.udhaarBalance}
              </p>
              <p className="text-3xl font-extrabold mt-1">
                {formatINR(account.outstandingBalance)}
              </p>
              <p className="text-xs mt-1 opacity-90">
                Credit Status: {account.creditApproved ? 'Approved' : 'Pending / Suspended'} • Approved Limit:{' '}
                {formatINR(account.creditLimit)}
              </p>
            </div>
            {account.outstandingBalance > 0 && (
              <div className="flex items-start gap-2 text-xs bg-white/80 rounded-xl p-3 border border-amber-200 max-w-xs">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  Payment Reminder: Balance of {formatINR(account.outstandingBalance)} is due. Pay at the shop or via UPI and submit a payment confirmation below.
                </span>
              </div>
            )}
          </div>

          {/* Transaction & Receipt History */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-emerald-600" />
              Credit Transactions &amp; Payment Receipts
            </h2>
            {transactions.length === 0 ? (
              <p className="text-sm text-slate-500">No ledger transactions yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="py-2 pr-4">Receipt #</th>
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Type</th>
                      <th className="py-2 pr-4">Amount</th>
                      <th className="py-2 pr-4">Balance After</th>
                      <th className="py-2">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transactions.map((tx) => (
                      <tr key={tx._id}>
                        <td className="py-2.5 pr-4 font-bold text-slate-900">{tx.receiptNumber}</td>
                        <td className="py-2.5 pr-4 text-xs text-slate-500">
                          {new Date(tx.createdAt).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 pr-4 text-xs font-semibold capitalize">
                          {tx.type.replace(/_/g, ' ')} ({tx.paymentMethod})
                        </td>
                        <td
                          className={`py-2.5 pr-4 font-bold ${
                            tx.direction === 'credit' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {tx.direction === 'credit' ? '-' : '+'}
                          {formatINR(tx.amount)}
                        </td>
                        <td className="py-2.5 pr-4 font-semibold">{formatINR(tx.balanceAfter)}</td>
                        <td className="py-2.5 text-xs text-slate-600">{tx.note || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Request Payment Confirmation or Ledger Correction */}
          <form
            onSubmit={handleSubmitRequest}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <h2 className="font-bold text-slate-900 text-sm">
              Request Payment Confirmation or Ledger Correction
            </h2>
            {feedback && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>{feedback}</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Request Type
                </label>
                <select
                  value={requestType}
                  onChange={(e) => setRequestType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="payment_confirmation">Confirm Payment Sent (UPI/Cash)</option>
                  <option value="ledger_correction">Request Ledger Correction</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Amount (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g. 500"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Details / UPI Reference / Note *
                </label>
                <textarea
                  required
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="e.g. Paid ₹500 via GPay at 5:30 PM, Ref #12345"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Submitting...' : 'Submit Request to Owner'}
            </button>

            {requests.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-xs font-bold text-slate-600">Recent Requests</p>
                {requests.slice(0, 5).map((r) => (
                  <div
                    key={r._id}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs flex justify-between gap-2"
                  >
                    <div>
                      <p className="font-semibold text-slate-800">
                        {r.requestType.replace(/_/g, ' ')} {r.amount > 0 ? `• ${formatINR(r.amount)}` : ''}
                      </p>
                      <p className="text-slate-600">{r.message}</p>
                      {r.adminResponse && (
                        <p className="text-emerald-800 mt-0.5">Owner reply: {r.adminResponse}</p>
                      )}
                    </div>
                    <span className="font-bold capitalize text-slate-700">{r.status}</span>
                  </div>
                ))}
              </div>
            )}
          </form>
        </>
      )}
    </div>
  );
}


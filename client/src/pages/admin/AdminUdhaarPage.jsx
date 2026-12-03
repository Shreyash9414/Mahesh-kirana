import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Search, Download, Printer, Plus, Check, X } from 'lucide-react';
import { apiFetch, getStoredToken } from '../../api/client.js';
import { formatINR, formatIndianPhone } from '../../utils/format.js';

export default function AdminUdhaarPage() {
  const [accounts, setAccounts] = useState([]);
  const [totalOutstanding, setTotalOutstanding] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [requests, setRequests] = useState([]);

  // Approve/create account for customer
  const [custSearch, setCustSearch] = useState('');
  const [custResults, setCustResults] = useState([]);
  const [creditLimit, setCreditLimit] = useState('2000');

  // Record transaction form
  const [txType, setTxType] = useState('credit_purchase');
  const [txAmount, setTxAmount] = useState('');
  const [txMethod, setTxMethod] = useState('Cash');
  const [txDirection, setTxDirection] = useState('debit');
  const [txNote, setTxNote] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [txBusy, setTxBusy] = useState(false);

  const loadAccounts = useCallback(async () => {
    const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    const [accData, reqData] = await Promise.all([
      apiFetch(`/api/udhaar/accounts${qs}`),
      apiFetch('/api/udhaar/requests'),
    ]);
    setAccounts(accData.accounts || []);
    setTotalOutstanding(accData.totalOutstanding || 0);
    setRequests(reqData.requests || []);
  }, [search]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const loadAccountDetail = useCallback(
    async (accId) => {
      const params = new URLSearchParams();
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const data = await apiFetch(`/api/udhaar/accounts/${accId}?${params.toString()}`);
      setSelectedAccount(data.account);
      setTransactions(data.transactions || []);
    },
    [dateFrom, dateTo]
  );

  useEffect(() => {
    if (selectedAccount?._id) {
      loadAccountDetail(selectedAccount._id);
    }
  }, [dateFrom, dateTo]);

  const handleSearchCustomers = async () => {
    const qs = custSearch.trim() ? `?search=${encodeURIComponent(custSearch.trim())}` : '';
    const data = await apiFetch(`/api/udhaar/customers${qs}`);
    setCustResults(data.customers || []);
  };

  const handleApproveCustomer = async (customer) => {
    try {
      const res = await apiFetch('/api/udhaar/accounts', {
        method: 'POST',
        body: JSON.stringify({
          customerId: customer._id,
          creditLimit: Number(creditLimit) || 2000,
          creditApproved: true,
        }),
      });
      setCustResults([]);
      setCustSearch('');
      await loadAccounts();
      await loadAccountDetail(res.account._id);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleRecordTransaction = async (e) => {
    e.preventDefault();
    if (!selectedAccount) return;
    setTxBusy(true);
    try {
      const idempotencyKey = `udh-${selectedAccount._id}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;
      await apiFetch(`/api/udhaar/accounts/${selectedAccount._id}/transactions`, {
        method: 'POST',
        body: JSON.stringify({
          type: txType,
          amount: Number(txAmount),
          direction: txDirection,
          paymentMethod: txMethod,
          note: txNote,
          idempotencyKey,
        }),
      });
      setTxAmount('');
      setTxNote('');
      await Promise.all([loadAccounts(), loadAccountDetail(selectedAccount._id)]);
    } catch (err) {
      alert(err.message);
    } finally {
      setTxBusy(false);
    }
  };

  const handleResolveRequest = async (id, status) => {
    const adminResponse = window.prompt('Optional response note to customer:') || '';
    await apiFetch(`/api/udhaar/requests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminResponse }),
    });
    await loadAccounts();
  };

  const handleExportCsv = async () => {
    const params = new URLSearchParams();
    if (selectedAccount?._id) params.set('accountId', selectedAccount._id);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);

    const base = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
    const res = await fetch(`${base}/api/udhaar/export/csv?${params.toString()}`, {
      headers: { Authorization: `Bearer ${getStoredToken()}` },
    });
    const csvText = await res.text();
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mahesh-kirana-udhaar-ledger.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingRequests = requests.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Digital Udhaar Ledger</h1>
          <p className="text-sm text-slate-500">
            Approve customer credit accounts, record purchases/payments, and export ledger reports
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print / Save PDF
          </button>
        </div>
      </div>

      {/* KPI & Approve New Customer Credit */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500">Total Outstanding Credit</p>
          <p className="text-2xl font-extrabold text-amber-700 mt-1">
            {formatINR(totalOutstanding)}
          </p>
          <p className="text-xs text-slate-500">{accounts.length} credit account(s)</p>
        </div>

        <div className="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
          <p className="text-xs font-bold text-slate-800">
            Approve New Customer for Udhaar Credit
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={custSearch}
              onChange={(e) => setCustSearch(e.target.value)}
              placeholder="Search registered customer by name or mobile..."
              className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <input
              type="number"
              value={creditLimit}
              onChange={(e) => setCreditLimit(e.target.value)}
              placeholder="Limit ₹"
              className="w-24 px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <button
              type="button"
              onClick={handleSearchCustomers}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
            >
              Find Customer
            </button>
          </div>
          {custResults.length > 0 && (
            <div className="space-y-1.5 max-h-32 overflow-y-auto pt-1">
              {custResults.map((c) => (
                <div
                  key={c._id}
                  className="flex items-center justify-between p-2 rounded-lg bg-slate-50 text-xs"
                >
                  <span>
                    <strong>{c.name}</strong> ({formatIndianPhone(c.phone)})
                  </span>
                  <button
                    type="button"
                    onClick={() => handleApproveCustomer(c)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Approve Credit
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Pending Customer Requests */}
      {pendingRequests.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
          <p className="text-xs font-bold text-amber-950">
            Pending Customer Payment / Correction Requests ({pendingRequests.length})
          </p>
          {pendingRequests.map((r) => (
            <div
              key={r._id}
              className="bg-white rounded-xl p-3 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div>
                <p className="font-bold text-slate-900">
                  {r.customer?.name} ({formatIndianPhone(r.customer?.phone)}) •{' '}
                  {r.requestType.replace(/_/g, ' ')} {r.amount > 0 ? `• ${formatINR(r.amount)}` : ''}
                </p>
                <p className="text-slate-600">{r.message}</p>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => handleResolveRequest(r._id, 'approved')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                >
                  <Check className="w-3 h-3" /> Mark Resolved
                </button>
                <button
                  type="button"
                  onClick={() => handleResolveRequest(r._id, 'rejected')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                >
                  <X className="w-3 h-3" /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Accounts List */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 h-fit">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search account by name/phone..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>

          <div className="space-y-2 max-h-[420px] overflow-y-auto">
            {accounts.map((acc) => (
              <button
                key={acc._id}
                type="button"
                onClick={() => loadAccountDetail(acc._id)}
                className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                  selectedAccount?._id === acc._id
                    ? 'border-emerald-600 bg-emerald-50'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="font-bold text-sm text-slate-900">{acc.customerName}</span>
                  <span className="font-extrabold text-sm text-amber-700">
                    {formatINR(acc.outstandingBalance)}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{formatIndianPhone(acc.customerPhone)}</p>
              </button>
            ))}
            {accounts.length === 0 && (
              <p className="text-xs text-slate-500 text-center py-6">No Udhaar accounts yet.</p>
            )}
          </div>
        </div>

        {/* Selected Account Ledger & Transaction Form */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
          {!selectedAccount ? (
            <div className="text-center py-12 text-sm text-slate-500">
              <BookOpen className="w-9 h-9 text-slate-300 mx-auto mb-2" />
              Select a customer account on the left to view ledger or record a transaction.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    {selectedAccount.customerName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {formatIndianPhone(selectedAccount.customerPhone)} • Limit:{' '}
                    {formatINR(selectedAccount.creditLimit)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Balance Due</p>
                  <p className="text-2xl font-extrabold text-amber-700">
                    {formatINR(selectedAccount.outstandingBalance)}
                  </p>
                </div>
              </div>

              {/* Record Credit / Payment / Adjustment */}
              <form
                onSubmit={handleRecordTransaction}
                className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3"
              >
                <p className="text-xs font-bold text-slate-800">Record Ledger Transaction</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <select
                    value={txType}
                    onChange={(e) => setTxType(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    <option value="credit_purchase">Credit Purchase (+ Balance)</option>
                    <option value="payment">Payment Received (- Balance)</option>
                    <option value="adjustment">Balance Adjustment</option>
                  </select>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    placeholder="Amount (₹)"
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  />
                  {txType === 'payment' ? (
                    <select
                      value={txMethod}
                      onChange={(e) => setTxMethod(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                    </select>
                  ) : txType === 'adjustment' ? (
                    <select
                      value={txDirection}
                      onChange={(e) => setTxDirection(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="debit">Increase Balance (+)</option>
                      <option value="credit">Reduce Balance (-)</option>
                    </select>
                  ) : null}
                  <input
                    type="text"
                    value={txNote}
                    onChange={(e) => setTxNote(e.target.value)}
                    placeholder="Note / items / receipt note..."
                    className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={txBusy}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                >
                  {txBusy ? 'Recording...' : 'Record Ledger Entry'}
                </button>
              </form>

              {/* Date Filter + Audit Trail */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-700">Transaction Audit Trail</p>
                  <div className="flex items-center gap-2 text-xs">
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="px-2 py-1 rounded-lg border border-slate-200"
                    />
                    <span>to</span>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="px-2 py-1 rounded-lg border border-slate-200"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="py-2 pr-3">Receipt</th>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">Amount</th>
                        <th className="py-2 pr-3">Balance</th>
                        <th className="py-2">Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {transactions.map((t) => (
                        <tr key={t._id}>
                          <td className="py-2 pr-3 font-bold">{t.receiptNumber}</td>
                          <td className="py-2 pr-3 text-slate-500">
                            {new Date(t.createdAt).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 pr-3 capitalize">{t.type.replace(/_/g, ' ')}</td>
                          <td
                            className={`py-2 pr-3 font-bold ${
                              t.direction === 'credit' ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {t.direction === 'credit' ? '-' : '+'}
                            {formatINR(t.amount)}
                          </td>
                          <td className="py-2 pr-3 font-semibold">{formatINR(t.balanceAfter)}</td>
                          <td className="py-2 text-slate-600">{t.note || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}


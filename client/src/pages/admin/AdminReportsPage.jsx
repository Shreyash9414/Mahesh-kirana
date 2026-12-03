import { useState } from 'react';
import { Download, FileText, FileSpreadsheet } from 'lucide-react';
import { downloadAuthExport } from '../../utils/exportDownload.js';
import { CATEGORIES } from '../../utils/format.js';

const REPORT_TYPES = [
  {
    id: 'sales',
    title: 'Sales & Profit Report',
    desc: 'Completed/paid revenue, product-wise cost, profit & margin breakdown.',
  },
  {
    id: 'inventory',
    title: 'Inventory Valuation & Stock Status',
    desc: 'SKU, available quantity, reserved stock, cost vs selling price, low-stock status.',
  },
  {
    id: 'expiry',
    title: 'Expiry & Batch Audit Report',
    desc: 'Batch numbers, remaining units, expiry dates, and approved clearance discounts.',
  },
  {
    id: 'suppliers',
    title: 'Supplier Invoices & Payables',
    desc: 'Supplier invoices, paid amounts, and remaining outstanding balances.',
  },
];

export function AdminReportsPage() {
  const [range, setRange] = useState('30d');
  const [category, setCategory] = useState('All');
  const [paymentMethod, setPaymentMethod] = useState('All');
  const [busyKey, setBusyKey] = useState('');
  const [msg, setMsg] = useState('');

  const handleDownload = async (type, format) => {
    setBusyKey(`${type}-${format}`);
    setMsg('');
    try {
      await downloadAuthExport({ type, format, range, category, paymentMethod });
      setMsg(`Downloaded ${type} report (${format.toUpperCase()}).`);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusyKey('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Reports &amp; Exports</h1>
        <p className="text-sm text-slate-500">
          Download real-time CSV spreadsheets and printable PDF reports from live store data
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3">
        <select
          value={range}
          onChange={(e) => setRange(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="today">Today</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
          <option value="90d">Last 90 Days</option>
          <option value="month">This Month</option>
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="All">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={paymentMethod}
          onChange={(e) => setPaymentMethod(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="All">All Payment Methods</option>
          <option value="COD">COD</option>
          <option value="UPI">UPI</option>
          <option value="Cash">Cash</option>
        </select>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {REPORT_TYPES.map((rep) => (
          <div
            key={rep.id}
            className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-emerald-700">
                <FileSpreadsheet className="w-5 h-5" />
                <h2 className="font-bold text-slate-900">{rep.title}</h2>
              </div>
              <p className="text-xs text-slate-500">{rep.desc}</p>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={busyKey === `${rep.id}-csv`}
                onClick={() => handleDownload(rep.id, 'csv')}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                Download CSV
              </button>
              <button
                type="button"
                disabled={busyKey === `${rep.id}-pdf`}
                onClick={() => handleDownload(rep.id, 'pdf')}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <FileText className="w-3.5 h-3.5" />
                Download PDF
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}


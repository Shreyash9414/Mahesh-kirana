import { useEffect, useState } from 'react';
import { Mic } from 'lucide-react';
import { apiFetch } from '../../api/client.js';

export default function AdminVoiceAnalyticsPage() {
  const [data, setData] = useState({ totalSearches: 0, byLanguage: [], logs: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/voice/analytics')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Voice Search Analytics</h1>
        <p className="text-sm text-slate-500">
          Multilingual voice grocery queries in English, Hindi, and Marathi
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500">Total Voice Queries</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{data.totalSearches}</p>
        </div>
        {(data.byLanguage || []).map((b) => (
          <div key={b._id} className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500 uppercase">
              Language: {b._id}
            </p>
            <p className="text-2xl font-extrabold text-emerald-700 mt-1">{b.count}</p>
            <p className="text-xs text-slate-500">{b.added} items added to cart</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
          <Mic className="w-4 h-4 text-emerald-600" />
          Recent Voice Search Logs
        </h2>
        {loading ? (
          <p className="text-sm text-slate-500">Loading analytics...</p>
        ) : data.logs.length === 0 ? (
          <p className="text-sm text-slate-500">No voice searches recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2 pr-4">Time</th>
                  <th className="py-2 pr-4">Language</th>
                  <th className="py-2 pr-4">Spoken Transcript</th>
                  <th className="py-2 pr-4">Matched Products</th>
                  <th className="py-2">Added to Cart</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.logs.map((l) => (
                  <tr key={l._id}>
                    <td className="py-2.5 pr-4 text-slate-500 whitespace-nowrap">
                      {new Date(l.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 pr-4 uppercase font-bold">{l.language}</td>
                    <td className="py-2.5 pr-4 font-semibold text-slate-900">{l.transcript}</td>
                    <td className="py-2.5 pr-4 text-slate-700">
                      {(l.parsedItems || [])
                        .map((i) => `${i.matchedProductName} × ${i.quantity}`)
                        .join(', ') || 'No match'}
                    </td>
                    <td className="py-2.5 font-bold text-emerald-700">{l.addedToCartCount}</td>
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


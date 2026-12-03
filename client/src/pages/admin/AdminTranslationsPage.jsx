import { useState } from 'react';
import { Languages, Save, CheckCircle2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { apiFetch } from '../../api/client.js';

export default function AdminTranslationsPage() {
  const { products, fetchProducts } = useStore();
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');
  const [savedId, setSavedId] = useState('');

  const getDraft = (p) => {
    if (drafts[p._id]) return drafts[p._id];
    return {
      hiName: p.translations?.hi?.name || '',
      hiDesc: p.translations?.hi?.description || '',
      mrName: p.translations?.mr?.name || '',
      mrDesc: p.translations?.mr?.description || '',
      keywords: (p.searchKeywords || []).join(', '),
    };
  };

  const updateDraft = (id, p, field, value) => {
    const base = getDraft(p);
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...base, [field]: value },
    }));
  };

  const saveProductTranslation = async (p) => {
    const d = getDraft(p);
    setSavingId(p._id);
    setSavedId('');
    try {
      await apiFetch(`/api/products/${p._id}/translations`, {
        method: 'PATCH',
        body: JSON.stringify({
          translations: {
            hi: { name: d.hiName, description: d.hiDesc },
            mr: { name: d.mrName, description: d.mrDesc },
          },
          searchKeywords: d.keywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
        }),
      });
      await fetchProducts();
      setSavedId(p._id);
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingId('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Product Translations</h1>
        <p className="text-sm text-slate-500">
          Add Hindi, Marathi, and transliterated search keywords so customers can search and shop in their preferred language
        </p>
      </div>

      {products.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          <Languages className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          Add products first under Products &amp; Stock.
        </div>
      ) : (
        <div className="space-y-4">
          {products.map((p) => {
            const d = getDraft(p);
            return (
              <div
                key={p._id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-bold text-slate-900">{p.name}</h2>
                    <p className="text-xs text-slate-500">
                      {p.category} • {p.unit}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingId === p._id}
                    onClick={() => saveProductTranslation(p)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    {savedId === p._id ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Saved
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />{' '}
                        {savingId === p._id ? 'Saving...' : 'Save Translations'}
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Hindi Name (हिन्दी नाम)
                    </label>
                    <input
                      type="text"
                      value={d.hiName}
                      onChange={(e) => updateDraft(p._id, p, 'hiName', e.target.value)}
                      placeholder="उदा. बासमती चावल"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Marathi Name (मराठी नाव)
                    </label>
                    <input
                      type="text"
                      value={d.mrName}
                      onChange={(e) => updateDraft(p._id, p, 'mrName', e.target.value)}
                      placeholder="उदा. बासमती तांदूळ"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Search Keywords &amp; Transliterations (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={d.keywords}
                      onChange={(e) => updateDraft(p._id, p, 'keywords', e.target.value)}
                      placeholder="chawal, tandul, taandul, rice, bhat"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}


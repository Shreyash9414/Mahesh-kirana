import { useCallback, useEffect, useState } from 'react';
import { Truck, Plus, RefreshCw, MapPin, ShieldCheck, X } from 'lucide-react';
import { apiFetch, getSseUrl } from '../../api/client.js';
import { useStore } from '../../context/StoreContext.jsx';
import { formatIndianPhone } from '../../utils/format.js';
import DeliveryLiveMap from '../../components/DeliveryLiveMap.jsx';

export function AdminDeliveryPersonnelPage() {
  const { settings } = useStore();
  const [personnel, setPersonnel] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    vehicleType: 'Bike',
    vehicleNumber: '',
    maxActiveOrders: '3',
    password: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadPersonnel = useCallback(async () => {
    try {
      const data = await apiFetch('/api/delivery/personnel');
      setPersonnel(data.personnel || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPersonnel();
    const src = new EventSource(getSseUrl());
    src.addEventListener('delivery_updated', loadPersonnel);
    src.addEventListener('orders_updated', loadPersonnel);
    return () => src.close();
  }, [loadPersonnel]);

  const handleAdd = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiFetch('/api/delivery/personnel', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          maxActiveOrders: Number(form.maxActiveOrders) || 3,
        }),
      });
      setModalOpen(false);
      setForm({ name: '', phone: '', vehicleType: 'Bike', vehicleNumber: '', maxActiveOrders: '3', password: '' });
      await loadPersonnel();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleAvailability = async (dp) => {
    try {
      await apiFetch(`/api/delivery/personnel/${dp._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isAvailable: !dp.isAvailable }),
      });
      await loadPersonnel();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Delivery Personnel &amp; Live Map</h1>
          <p className="text-sm text-slate-500">
            Manage delivery riders, capacity limits, availability, and opt-in GPS locations
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={loadPersonnel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
          >
            <Plus className="w-4 h-4" />
            Add Delivery Rider
          </button>
        </div>
      </div>

      {/* Live Map */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-emerald-600" />
            Live Delivery Map (Consent-Based GPS)
          </h2>
          <span className="text-xs text-slate-500">
            Only riders who explicitly enable live location sharing appear on the map
          </span>
        </div>
        <DeliveryLiveMap
          shopLocation={settings?.shopLocation}
          deliveryRadiusKm={settings?.deliveryRadiusKm || 3}
          personnel={personnel}
          height="300px"
        />
      </div>

      {/* Riders Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading delivery personnel...</div>
        ) : personnel.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Truck className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm text-slate-500">No delivery personnel added yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Rider</th>
                  <th className="py-3 px-4">Vehicle</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Active Orders / Capacity</th>
                  <th className="py-3 px-4">GPS Sharing</th>
                  <th className="py-3 px-4">Completed</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {personnel.map((dp) => (
                  <tr key={dp._id}>
                    <td className="py-3 px-4">
                      <p className="font-bold text-slate-900">{dp.name}</p>
                      <p className="text-xs text-slate-500">{formatIndianPhone(dp.phone)}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {dp.vehicleType} {dp.vehicleNumber ? `• ${dp.vehicleNumber}` : ''}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          dp.availabilityStatus === 'available'
                            ? 'bg-emerald-100 text-emerald-800'
                            : dp.availabilityStatus === 'busy'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {dp.availabilityStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      {dp.activeOrderCount || 0} / {dp.maxActiveOrders}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {dp.locationSharingEnabled ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Live GPS ON
                        </span>
                      ) : (
                        <span className="text-slate-400">Off (privacy protected)</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-semibold">{dp.totalDeliveriesCompleted || 0}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => toggleAvailability(dp)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          dp.isAvailable
                            ? 'border-slate-200 text-slate-700 hover:bg-slate-50'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        }`}
                      >
                        {dp.isAvailable ? 'Mark Unavailable' : 'Mark Available'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Add Delivery Personnel</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {error}
              </div>
            )}
            <form onSubmit={handleAdd} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">10-Digit Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle</label>
                  <select
                    value={form.vehicleType}
                    onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="Bike">Bike</option>
                    <option value="Scooter">Scooter</option>
                    <option value="Cycle">Cycle</option>
                    <option value="Van">Van</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Max Capacity</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={form.maxActiveOrders}
                    onChange={(e) => setForm({ ...form, maxActiveOrders: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Rider Portal Login Password (optional — creates delivery login)
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Min 6 chars for /delivery portal login"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                >
                  {saving ? 'Adding...' : 'Add Rider'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}


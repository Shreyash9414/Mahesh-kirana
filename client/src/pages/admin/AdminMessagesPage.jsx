import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  MessageSquareText,
  RefreshCw,
  Send,
  Smartphone,
  Sparkles,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../api/client.js';

const CATEGORY_OPTIONS = [
  { value: 'festival', label: 'Festival Campaign' },
  { value: 'new_product', label: 'New Products Available' },
  { value: 'discount', label: 'Special Offers & Discounts' },
  { value: 'announcement', label: 'Store Announcement' },
];

const STATUS_BADGES = {
  sent: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  scheduled: 'bg-sky-100 text-sky-800 border-sky-200',
  sending: 'bg-amber-100 text-amber-800 border-amber-200',
  partially_failed: 'bg-amber-100 text-amber-800 border-amber-200',
  failed: 'bg-red-100 text-red-800 border-red-200',
  unconfigured: 'bg-slate-100 text-slate-700 border-slate-300',
  cancelled: 'bg-slate-100 text-slate-500 border-slate-200',
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
};

function createSubmissionKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `sms-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function defaultScheduleDateTime() {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  const offsetMs = date.getTimezoneOffset() * 60 * 1000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function AdminMessagesPage() {
  const [statusInfo, setStatusInfo] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerSummary, setCustomerSummary] = useState({
    totalCustomers: 0,
    optedInCount: 0,
    optedOutCount: 0,
    deliveryRadiusKm: 3,
  });
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);

  // Composer state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('festival');
  const [festivalKey, setFestivalKey] = useState('diwali');
  const [message, setMessage] = useState('');
  const [dltTemplateId, setDltTemplateId] = useState('');

  // Targeting state
  const [targetAudience, setTargetAudience] = useState('all_opted_in');
  const [selectedCustomerIds, setSelectedCustomerIds] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [deliveryAreaMaxKm, setDeliveryAreaMaxKm] = useState('3');
  const [deliveryAreaKeyword, setDeliveryAreaKeyword] = useState('');

  // Schedule vs Send Now
  const [sendMode, setSendMode] = useState('send_now');
  const [scheduledAt, setScheduledAt] = useState(defaultScheduleDateTime);

  // Recipient preview
  const [preview, setPreview] = useState({
    count: 0,
    recipients: [],
    excludedNonOptInCount: 0,
    invalidOrDuplicateSkipped: 0,
  });
  const [previewLoading, setPreviewLoading] = useState(false);

  // Modal & alerts
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submissionKey, setSubmissionKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [expandedCampaignId, setExpandedCampaignId] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [statusData, customersData, campaignsData] = await Promise.all([
        apiFetch('/api/sms/status'),
        apiFetch('/api/sms/customers'),
        apiFetch('/api/sms/campaigns'),
      ]);
      setStatusInfo(statusData);
      setTemplates(statusData.templates || []);
      setCustomers(customersData.customers || []);
      setCustomerSummary(
        customersData.summary || {
          totalCustomers: 0,
          optedInCount: 0,
          optedOutCount: 0,
          deliveryRadiusKm: 3,
        }
      );
      setCampaigns(campaignsData.campaigns || []);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to load Customer Messages data.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const refreshPreview = useCallback(async () => {
    setPreviewLoading(true);
    try {
      const data = await apiFetch('/api/sms/preview-recipients', {
        method: 'POST',
        body: JSON.stringify({
          targetAudience,
          selectedCustomerIds,
          deliveryAreaMaxKm,
          deliveryAreaKeyword,
        }),
      });
      setPreview(data);
    } catch {
      // ignore transient preview error
    } finally {
      setPreviewLoading(false);
    }
  }, [targetAudience, selectedCustomerIds, deliveryAreaMaxKm, deliveryAreaKeyword]);

  useEffect(() => {
    const timer = setTimeout(() => {
      refreshPreview();
    }, 180);
    return () => clearTimeout(timer);
  }, [refreshPreview]);

  const applyTemplate = (tpl) => {
    setTitle(tpl.title);
    setCategory(tpl.category || 'festival');
    setFestivalKey(tpl.festivalKey || 'other');
    setMessage(tpl.message);
    setFeedback({ type: '', text: '' });
  };

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        (c.savedAddress?.fullAddress || '').toLowerCase().includes(q) ||
        (c.savedAddress?.landmark || '').toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const toggleCustomerSelection = (id) => {
    setSelectedCustomerIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllOptedIn = () => {
    setSelectedCustomerIds(customers.filter((c) => c.smsConsent).map((c) => c._id));
  };

  const openConfirmModal = async (modeOverride = sendMode) => {
    setFeedback({ type: '', text: '' });
    if (!title.trim()) {
      setFeedback({ type: 'error', text: 'Please enter a campaign title.' });
      return;
    }
    if (!message.trim()) {
      setFeedback({ type: 'error', text: 'Please enter the SMS message text.' });
      return;
    }
    if (modeOverride === 'schedule' && !scheduledAt) {
      setFeedback({ type: 'error', text: 'Please select a date and time for the scheduled SMS.' });
      return;
    }
    setSendMode(modeOverride);
    await refreshPreview();
    setSubmissionKey(createSubmissionKey());
    setConfirmOpen(true);
  };

  const handleConfirmSubmit = async () => {
    setSubmitting(true);
    setFeedback({ type: '', text: '' });
    try {
      const payload = {
        title: title.trim(),
        category,
        festivalKey,
        message: message.trim(),
        dltTemplateId: dltTemplateId.trim(),
        targetAudience,
        selectedCustomerIds: targetAudience === 'selected' ? selectedCustomerIds : [],
        deliveryAreaMaxKm: targetAudience === 'delivery_area' ? deliveryAreaMaxKm : 3,
        deliveryAreaKeyword: targetAudience === 'delivery_area' ? deliveryAreaKeyword : '',
        mode: sendMode,
        scheduledAt: sendMode === 'schedule' ? new Date(scheduledAt).toISOString() : null,
        submissionKey,
      };

      const data = await apiFetch('/api/sms/campaigns', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setConfirmOpen(false);
      await loadAll();
      if (sendMode === 'schedule') {
        setFeedback({
          type: data.configWarning ? 'warning' : 'success',
          text: data.configWarning
            ? `Campaign scheduled for ${new Date(scheduledAt).toLocaleString()}. Note: ${data.configWarning}`
            : `Campaign scheduled for ${data.campaign.recipientCount} opted-in customer(s).`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: `SMS campaign processed for ${data.campaign.sentCount}/${data.campaign.recipientCount} opted-in customer(s).`,
        });
      }
    } catch (err) {
      setConfirmOpen(false);
      await loadAll();
      setFeedback({
        type: 'warning',
        text: err.message || 'Could not send SMS campaign.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendCampaignNow = async (campaignId) => {
    setFeedback({ type: '', text: '' });
    try {
      const data = await apiFetch(`/api/sms/campaigns/${campaignId}/send`, { method: 'POST' });
      await loadAll();
      setFeedback({
        type: 'success',
        text: `Campaign sent to ${data.campaign.sentCount}/${data.campaign.recipientCount} recipient(s).`,
      });
    } catch (err) {
      await loadAll();
      setFeedback({ type: 'warning', text: err.message || 'Failed to dispatch campaign.' });
    }
  };

  const handleCancelCampaign = async (campaignId) => {
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/api/sms/campaigns/${campaignId}/cancel`, { method: 'PATCH' });
      await loadAll();
      setFeedback({ type: 'success', text: 'Scheduled campaign cancelled.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to cancel scheduled campaign.' });
    }
  };

  const charCount = message.length;
  const smsSegments = charCount === 0 ? 0 : Math.ceil(charCount / 160);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Customer Messages</h1>
          <p className="text-sm text-slate-600">
            Send festival offers, new arrivals, discounts, and store announcements to opted-in customers via SMS.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* SMS / TRAI DLT Configuration Status Banner */}
      {statusInfo && (
        <div
          className={`rounded-2xl border p-4 text-sm ${
            statusInfo.configured
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-3">
            {statusInfo.configured ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            )}
            <div className="space-y-1">
              <p className="font-semibold">
                {statusInfo.configured
                  ? `SMS Gateway Ready (${statusInfo.provider.toUpperCase()} • Sender: ${statusInfo.senderId})`
                  : 'SMS Gateway Not Configured Yet (TRAI DLT & Provider Credentials Required)'}
              </p>
              <p className="text-xs opacity-90">{statusInfo.message}</p>
              {!statusInfo.configured && statusInfo.missing?.length > 0 && (
                <p className="text-xs font-medium">
                  Missing in <code className="rounded bg-amber-100 px-1 py-0.5">server/.env</code>:{' '}
                  {statusInfo.missing.join(', ')}. Live delivery will never be simulated without valid provider credentials.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {feedback.text && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : feedback.type === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Main Composer & Phone Preview Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left 2 cols: Templates, Composer, Targeting */}
        <div className="space-y-5 lg:col-span-2">
          {/* Templates */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Festival & Promotion Templates
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  {tpl.title}
                </button>
              ))}
            </div>
          </div>

          {/* Composer */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">Compose SMS Campaign</h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Campaign Title
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Diwali Dry Fruits & Sweets Offer"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Campaign Type
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">SMS Message Text</label>
                <span className="text-xs text-slate-500">
                  {charCount}/640 chars ({smsSegments} SMS segment{smsSegments === 1 ? '' : 's'})
                </span>
              </div>
              <textarea
                rows={4}
                maxLength={640}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write a concise, clear message mentioning Mahesh Kirana and General Store..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                TRAI DLT Template ID (optional override)
              </label>
              <input
                type="text"
                value={dltTemplateId}
                onChange={(e) => setDltTemplateId(e.target.value)}
                placeholder="Uses DLT_TEMPLATE_ID from server/.env if left blank"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Target Audience */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900">Select Target Customers</h2>
              </div>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                {previewLoading
                  ? 'Calculating recipients...'
                  : `${preview.count} Opted-In Recipient(s)`}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                {
                  id: 'all_opted_in',
                  label: 'All Opted-In Customers',
                  desc: `${customerSummary.optedInCount} opted in`,
                },
                {
                  id: 'selected',
                  label: 'Selected Customers',
                  desc: `${selectedCustomerIds.length} chosen`,
                },
                {
                  id: 'delivery_area',
                  label: 'Delivery Area',
                  desc: `Within ${deliveryAreaMaxKm || customerSummary.deliveryRadiusKm || 3} km / area`,
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTargetAudience(opt.id)}
                  className={`rounded-xl border p-3 text-left transition ${
                    targetAudience === opt.id
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <p className="text-xs font-bold">{opt.label}</p>
                  <p className="mt-0.5 text-[11px] opacity-75">{opt.desc}</p>
                </button>
              ))}
            </div>

            {/* Selected customers picker */}
            {targetAudience === 'selected' && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search customer name, phone, or area..."
                    className="w-full sm:w-64 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={selectAllOptedIn}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Select All Opted-In
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedCustomerIds([])}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="max-h-56 overflow-y-auto divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  {filteredCustomers.length === 0 ? (
                    <p className="p-3 text-xs text-slate-500">No registered customers match this search.</p>
                  ) : (
                    filteredCustomers.map((c) => {
                      const checked = selectedCustomerIds.includes(c._id);
                      return (
                        <label
                          key={c._id}
                          className={`flex items-center justify-between gap-3 px-3 py-2 text-xs ${
                            c.smsConsent ? 'cursor-pointer hover:bg-emerald-50/40' : 'bg-slate-50 opacity-70'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!c.smsConsent}
                              onChange={() => toggleCustomerSelection(c._id)}
                              className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                            />
                            <div>
                              <p className="font-semibold text-slate-900">
                                {c.name}{' '}
                                <span className="font-normal text-slate-500">({c.phone})</span>
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {c.savedAddress?.landmark || c.savedAddress?.fullAddress || 'No saved address'}
                                {c.distanceKm !== null ? ` • ${c.distanceKm} km away` : ''}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              c.smsConsent
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {c.smsConsent ? 'Opted In' : 'Opted Out'}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Delivery area options */}
            {targetAudience === 'delivery_area' && (
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                    <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                    Max Distance from Shop (km)
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    max="25"
                    step="0.5"
                    value={deliveryAreaMaxKm}
                    onChange={(e) => setDeliveryAreaMaxKm(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Area / Landmark / Pincode Keyword (optional)
                  </label>
                  <input
                    type="text"
                    value={deliveryAreaKeyword}
                    onChange={(e) => setDeliveryAreaKeyword(e.target.value)}
                    placeholder="e.g. Station Road, 400001"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>
            )}

            {preview.excludedNonOptInCount > 0 && (
              <p className="text-xs text-slate-600">
                Note: <strong>{preview.excludedNonOptInCount}</strong> customer(s) in this selection have not opted in or have unsubscribed and are automatically excluded.
              </p>
            )}

            {/* Send Now vs Schedule Controls */}
            <div className="border-t border-slate-100 pt-4 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="radio"
                    name="sendMode"
                    checked={sendMode === 'send_now'}
                    onChange={() => setSendMode('send_now')}
                    className="text-emerald-600"
                  />
                  Send Now
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="radio"
                    name="sendMode"
                    checked={sendMode === 'schedule'}
                    onChange={() => setSendMode('schedule')}
                    className="text-emerald-600"
                  />
                  Schedule Message
                </label>

                {sendMode === 'schedule' && (
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                  />
                )}
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => openConfirmModal('send_now')}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
                >
                  <Send className="h-4 w-4" />
                  Send Now
                </button>
                <button
                  type="button"
                  onClick={() => openConfirmModal('schedule')}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-600 bg-white px-4 py-2.5 text-sm font-bold text-emerald-700 hover:bg-emerald-50"
                >
                  <CalendarClock className="h-4 w-4" />
                  Schedule Message
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right col: Mobile SMS Preview & Consent Summary */}
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">Mobile SMS Preview</h2>
            </div>

            {/* Phone Mockup */}
            <div className="mx-auto max-w-[280px] rounded-[28px] border-4 border-slate-800 bg-slate-100 p-3 shadow-md">
              <div className="mx-auto mb-2.5 h-1.5 w-14 rounded-full bg-slate-700" />
              <div className="rounded-2xl bg-white p-3 shadow-inner min-h-[240px] flex flex-col justify-between">
                <div>
                  <div className="border-b border-slate-100 pb-2 text-center">
                    <p className="text-[11px] font-bold text-slate-900">
                      {statusInfo?.senderId || 'MKIRAN'}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Mahesh Kirana & General Store • SMS
                    </p>
                  </div>
                  <div className="mt-3">
                    <p className="mb-1 text-center text-[10px] text-slate-400">Today</p>
                    <div className="rounded-2xl rounded-tl-sm bg-emerald-50 border border-emerald-100 px-3 py-2.5 text-xs leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                      {message.trim() ||
                        'Select a festival template or type your message to preview how it appears on a customer’s mobile phone.'}
                    </div>
                  </div>
                </div>
                <div className="mt-4 border-t border-slate-100 pt-2 text-[10px] text-slate-400 text-center">
                  {preview.count} opted-in customer(s) • {smsSegments || 1} SMS
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Customer Opt-In Summary</h3>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 p-2.5">
                <p className="text-lg font-bold text-slate-900">{customerSummary.totalCustomers}</p>
                <p className="text-[11px] text-slate-500">Registered</p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-2.5">
                <p className="text-lg font-bold text-emerald-700">{customerSummary.optedInCount}</p>
                <p className="text-[11px] text-emerald-700">Opted In</p>
              </div>
              <div className="rounded-xl bg-slate-100 p-2.5">
                <p className="text-lg font-bold text-slate-600">{customerSummary.optedOutCount}</p>
                <p className="text-[11px] text-slate-500">Opted Out</p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Only registered customers with explicit promotional SMS consent receive campaigns. Opted-out numbers are strictly skipped on the server.
            </p>
          </div>
        </div>
      </div>

      {/* Campaign History */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Campaign History & Scheduled SMS</h2>
          <span className="text-xs text-slate-500">{campaigns.length} campaign(s)</span>
        </div>

        {campaigns.length === 0 ? (
          <p className="text-sm text-slate-500">No SMS campaigns have been created yet.</p>
        ) : (
          <div className="space-y-3">
            {campaigns.map((camp) => {
              const isExpanded = expandedCampaignId === camp._id;
              const badgeCls = STATUS_BADGES[camp.status] || STATUS_BADGES.draft;
              return (
                <div key={camp._id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900 text-sm">{camp.title}</span>
                        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeCls}`}>
                          {camp.status.replace('_', ' ')}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          {camp.category.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">{camp.message}</p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 pt-1">
                        <span>Recipients: {camp.recipientCount}</span>
                        <span>Sent: {camp.sentCount}</span>
                        <span>Failed: {camp.failedCount}</span>
                        {camp.excludedNonOptInCount > 0 && (
                          <span>Excluded (non-opt-in): {camp.excludedNonOptInCount}</span>
                        )}
                        <span>Provider: {camp.provider}</span>
                        {camp.scheduledAt && camp.status === 'scheduled' && (
                          <span className="inline-flex items-center gap-1 text-sky-700 font-medium">
                            <Clock className="h-3 w-3" />
                            Scheduled: {new Date(camp.scheduledAt).toLocaleString()}
                          </span>
                        )}
                        {camp.sentAt && (
                          <span>Sent at: {new Date(camp.sentAt).toLocaleString()}</span>
                        )}
                      </div>
                      {camp.providerError && (
                        <p className="text-xs text-amber-700 font-medium pt-1">
                          {camp.providerError}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {camp.status === 'scheduled' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSendCampaignNow(camp._id)}
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Send Now
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancelCampaign(camp._id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        </>
                      )}
                      {['unconfigured', 'failed'].includes(camp.status) && (
                        <button
                          type="button"
                          onClick={() => handleSendCampaignNow(camp._id)}
                          className="rounded-lg border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                        >
                          Retry Send
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCampaignId(isExpanded ? null : camp._id)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Recipients
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && camp.recipients?.length > 0 && (
                    <div className="mt-3 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 text-slate-600">
                          <tr>
                            <th className="px-3 py-1.5">Customer</th>
                            <th className="px-3 py-1.5">Phone</th>
                            <th className="px-3 py-1.5">Status</th>
                            <th className="px-3 py-1.5">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 bg-white">
                          {camp.recipients.map((r, idx) => (
                            <tr key={`${r.phone}-${idx}`}>
                              <td className="px-3 py-1.5 font-medium text-slate-800">
                                {r.name || 'Customer'}
                              </td>
                              <td className="px-3 py-1.5 text-slate-600">+91 {r.phone}</td>
                              <td className="px-3 py-1.5 font-semibold">{r.status}</td>
                              <td className="px-3 py-1.5 text-slate-500">
                                {r.providerMessageId || r.error || '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Dialog showing exact recipient count before sending */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {sendMode === 'schedule' ? 'Confirm Scheduled SMS' : 'Confirm Bulk SMS Send'}
                </h3>
                <p className="text-xs text-slate-500">
                  Please verify the recipient count and message text before proceeding.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-950">
              <p className="font-bold">
                Recipients: {preview.count} opted-in customer(s)
              </p>
              {sendMode === 'schedule' && scheduledAt && (
                <p className="text-xs mt-1">
                  Scheduled for: {new Date(scheduledAt).toLocaleString()}
                </p>
              )}
              {preview.excludedNonOptInCount > 0 && (
                <p className="text-xs mt-1 text-emerald-800">
                  Excluded (not opted in): {preview.excludedNonOptInCount}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <p className="font-bold text-slate-900">{title}</p>
              <p className="whitespace-pre-wrap">{message}</p>
            </div>

            {preview.recipients?.length > 0 && (
              <div className="max-h-28 overflow-y-auto rounded-xl border border-slate-200 p-2.5 text-xs text-slate-600 space-y-1">
                {preview.recipients.slice(0, 8).map((r) => (
                  <div key={r.phone} className="flex justify-between">
                    <span>{r.name}</span>
                    <span>+91 {r.phone}</span>
                  </div>
                ))}
                {preview.recipients.length > 8 && (
                  <p className="text-[11px] text-slate-400">
                    + {preview.recipients.length - 8} more recipient(s)
                  </p>
                )}
              </div>
            )}

            {statusInfo && !statusInfo.configured && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Warning: Live SMS gateway credentials / TRAI DLT IDs are not configured yet. Submitting now will record the attempt honestly as <code className="font-semibold">unconfigured</code> without simulating delivery.
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || preview.count === 0}
                onClick={handleConfirmSubmit}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting
                  ? 'Processing...'
                  : sendMode === 'schedule'
                    ? `Confirm & Schedule (${preview.count})`
                    : `Confirm & Send (${preview.count})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


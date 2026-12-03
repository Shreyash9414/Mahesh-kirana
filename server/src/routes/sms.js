import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { SmsCampaign } from '../models/SmsCampaign.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { getOrCreateStoreSettings } from '../utils/seed.js';
import { calculateDistanceKm, isValidCoordinate, roundDistanceKm } from '../utils/distance.js';
import { normalizeIndianPhone } from '../utils/phone.js';
import {
  FESTIVAL_AND_OFFER_TEMPLATES,
  getSmsConfigStatus,
  dispatchSmsBatches,
} from '../utils/smsService.js';

const router = Router();

function getJwtSecret() {
  return process.env.JWT_SECRET || 'dev-only-fallback-secret-change-in-env';
}

function getCustomerDistance(customer, settings) {
  const sLat = settings?.shopLocation?.latitude;
  const sLng = settings?.shopLocation?.longitude;
  const cLat = customer?.savedLocation?.latitude;
  const cLng = customer?.savedLocation?.longitude;

  if (!isValidCoordinate(sLat, sLng) || !isValidCoordinate(cLat, cLng)) {
    return null;
  }
  return roundDistanceKm(calculateDistanceKm(sLat, sLng, cLat, cLng));
}

function matchesDeliveryArea(customer, distanceKm, maxKm, keyword) {
  const cleanKeyword = String(keyword || '').trim().toLowerCase();
  const hasMaxKm = Number.isFinite(Number(maxKm)) && Number(maxKm) > 0;
  const numericMaxKm = hasMaxKm ? Number(maxKm) : null;

  if (cleanKeyword) {
    const addr = [
      customer?.savedAddress?.fullAddress || '',
      customer?.savedAddress?.landmark || '',
      customer?.savedAddress?.pincode || '',
    ]
      .join(' ')
      .toLowerCase();
    const keywordMatched = addr.includes(cleanKeyword);
    if (!keywordMatched) return false;
    if (numericMaxKm && distanceKm !== null) {
      return distanceKm <= numericMaxKm;
    }
    return true;
  }

  if (numericMaxKm) {
    return distanceKm !== null && distanceKm <= numericMaxKm;
  }

  return distanceKm !== null;
}

async function resolveTargetRecipients({
  targetAudience = 'all_opted_in',
  selectedCustomerIds = [],
  deliveryAreaMaxKm = 3,
  deliveryAreaKeyword = '',
}) {
  const settings = await getOrCreateStoreSettings();
  const customers = await User.find({ role: 'customer' })
    .select('name phone smsConsent savedAddress savedLocation')
    .sort({ name: 1 })
    .lean();

  const selectedSet = new Set(
    Array.isArray(selectedCustomerIds)
      ? selectedCustomerIds.map((id) => String(id))
      : []
  );

  let matchedCandidates = [];
  if (targetAudience === 'selected') {
    matchedCandidates = customers.filter((c) => selectedSet.has(String(c._id)));
  } else if (targetAudience === 'delivery_area') {
    const effectiveMaxKm =
      deliveryAreaMaxKm === '' || deliveryAreaMaxKm === null || deliveryAreaMaxKm === undefined
        ? settings.deliveryRadiusKm || 3
        : Number(deliveryAreaMaxKm);

    matchedCandidates = customers.filter((c) => {
      const distanceKm = getCustomerDistance(c, settings);
      return matchesDeliveryArea(c, distanceKm, effectiveMaxKm, deliveryAreaKeyword);
    });
  } else {
    matchedCandidates = customers;
  }

  const optedInCandidates = matchedCandidates.filter((c) => c.smsConsent === true);
  const excludedNonOptInCount = matchedCandidates.length - optedInCandidates.length;

  const seenPhones = new Set();
  const recipients = [];
  let invalidOrDuplicateSkipped = 0;

  for (const customer of optedInCandidates) {
    const normalizedPhone = normalizeIndianPhone(customer.phone);
    if (!normalizedPhone || seenPhones.has(normalizedPhone)) {
      invalidOrDuplicateSkipped += 1;
      continue;
    }
    seenPhones.add(normalizedPhone);

    const distanceKm = getCustomerDistance(customer, settings);
    recipients.push({
      customer: customer._id,
      name: customer.name,
      phone: normalizedPhone,
      distanceKm,
      areaSummary:
        customer.savedAddress?.landmark ||
        customer.savedAddress?.fullAddress ||
        customer.savedAddress?.pincode ||
        '',
    });
  }

  return {
    recipients,
    count: recipients.length,
    excludedNonOptInCount,
    invalidOrDuplicateSkipped,
  };
}

async function executeCampaignDispatch(campaign) {
  if (!campaign) return null;

  const resolved = await resolveTargetRecipients({
    targetAudience: campaign.targetAudience,
    selectedCustomerIds: campaign.selectedCustomerIds,
    deliveryAreaMaxKm: campaign.deliveryAreaMaxKm,
    deliveryAreaKeyword: campaign.deliveryAreaKeyword,
  });

  if (resolved.recipients.length === 0) {
    campaign.status = 'failed';
    campaign.recipientCount = 0;
    campaign.sentCount = 0;
    campaign.failedCount = 0;
    campaign.excludedNonOptInCount = resolved.excludedNonOptInCount;
    campaign.providerError =
      'No opted-in recipients with valid 10-digit Indian mobile numbers matched this target.';
    campaign.recipients = [];
    await campaign.save();
    return { configured: true, campaign, error: campaign.providerError };
  }

  const dispatchResult = await dispatchSmsBatches({
    recipients: resolved.recipients,
    message: campaign.message,
    dltTemplateId: campaign.dltTemplateId,
  });

  const recipientMetaByPhone = new Map(
    resolved.recipients.map((r) => [r.phone, r])
  );

  if (!dispatchResult.configured) {
    campaign.status = 'unconfigured';
    campaign.provider = dispatchResult.provider;
    campaign.providerError = dispatchResult.error;
    campaign.recipientCount = resolved.recipients.length;
    campaign.sentCount = 0;
    campaign.failedCount = 0;
    campaign.excludedNonOptInCount = resolved.excludedNonOptInCount;
    campaign.sentAt = null;
    campaign.recipients = dispatchResult.results.map((r) => {
      const meta = recipientMetaByPhone.get(r.phone);
      return {
        customer: meta?.customer || null,
        name: meta?.name || '',
        phone: r.phone,
        status: 'unconfigured',
        providerMessageId: '',
        error: r.error,
        sentAt: null,
      };
    });
    await campaign.save();
    return { configured: false, campaign, error: dispatchResult.error };
  }

  const now = new Date();
  let sentCount = 0;
  let failedCount = 0;
  const recipientDocs = dispatchResult.results.map((r) => {
    const meta = recipientMetaByPhone.get(r.phone);
    if (r.status === 'sent') sentCount += 1;
    else failedCount += 1;
    return {
      customer: meta?.customer || null,
      name: meta?.name || '',
      phone: r.phone,
      status: r.status,
      providerMessageId: r.providerMessageId || '',
      error: r.error || '',
      sentAt: r.status === 'sent' ? now : null,
    };
  });

  campaign.provider = dispatchResult.provider;
  campaign.recipientCount = resolved.recipients.length;
  campaign.sentCount = sentCount;
  campaign.failedCount = failedCount;
  campaign.excludedNonOptInCount = resolved.excludedNonOptInCount;
  campaign.recipients = recipientDocs;

  if (sentCount === resolved.recipients.length) {
    campaign.status = 'sent';
    campaign.providerError = '';
    campaign.sentAt = now;
  } else if (sentCount > 0) {
    campaign.status = 'partially_failed';
    campaign.providerError = `${failedCount} message(s) failed to deliver.`;
    campaign.sentAt = now;
  } else {
    campaign.status = 'failed';
    campaign.providerError =
      recipientDocs[0]?.error || 'All SMS deliveries failed at provider.';
    campaign.sentAt = null;
  }

  await campaign.save();
  return { configured: true, campaign, error: campaign.providerError };
}

/**
 * POST /api/sms/unsubscribe
 * Allows easy opt-out via unique unsubscribe token or authenticated customer session.
 */
router.post('/unsubscribe', async (req, res, next) => {
  try {
    const token = String(req.body?.token || req.query?.token || '').trim();
    let user = null;

    if (token) {
      user = await User.findOne({ smsUnsubscribeToken: token });
    } else {
      const authHeader = req.headers.authorization || '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      if (bearer) {
        try {
          const decoded = jwt.verify(bearer, getJwtSecret());
          user = await User.findById(decoded.sub);
        } catch {
          user = null;
        }
      }
    }

    if (!user) {
      return res.status(404).json({
        message:
          'Invalid or missing unsubscribe token. Please log in to your Profile page to manage SMS preferences.',
      });
    }

    user.smsConsent = false;
    user.smsConsentUpdatedAt = new Date();
    await user.save();

    return res.json({
      unsubscribed: true,
      phone: user.phone,
      message:
        'You have been unsubscribed from promotional SMS messages from Mahesh Kirana and General Store.',
    });
  } catch (err) {
    return next(err);
  }
});

// All remaining SMS campaign endpoints are strictly admin-only
router.use(requireAuth, requireAdmin);

router.get('/status', (req, res) => {
  const status = getSmsConfigStatus(String(req.query?.dltTemplateId || '').trim());
  res.json({
    ...status,
    templates: FESTIVAL_AND_OFFER_TEMPLATES,
  });
});

router.get('/templates', (_req, res) => {
  res.json({ templates: FESTIVAL_AND_OFFER_TEMPLATES });
});

router.get('/customers', async (_req, res, next) => {
  try {
    const settings = await getOrCreateStoreSettings();
    const customers = await User.find({ role: 'customer' })
      .select('name phone smsConsent smsConsentUpdatedAt savedAddress savedLocation createdAt')
      .sort({ smsConsent: -1, name: 1 })
      .lean();

    const radiusKm = settings.deliveryRadiusKm || 3;
    const enriched = customers.map((c) => {
      const distanceKm = getCustomerDistance(c, settings);
      return {
        _id: c._id,
        name: c.name,
        phone: c.phone,
        smsConsent: Boolean(c.smsConsent),
        smsConsentUpdatedAt: c.smsConsentUpdatedAt || null,
        savedAddress: c.savedAddress || {},
        savedLocation: c.savedLocation || {},
        distanceKm,
        withinRadius: distanceKm !== null ? distanceKm <= radiusKm : null,
      };
    });

    const optedInCount = enriched.filter((c) => c.smsConsent).length;
    res.json({
      customers: enriched,
      summary: {
        totalCustomers: enriched.length,
        optedInCount,
        optedOutCount: enriched.length - optedInCount,
        storeName: settings.storeName,
        deliveryRadiusKm: radiusKm,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/preview-recipients', async (req, res, next) => {
  try {
    const {
      targetAudience = 'all_opted_in',
      selectedCustomerIds = [],
      deliveryAreaMaxKm = 3,
      deliveryAreaKeyword = '',
    } = req.body || {};

    const result = await resolveTargetRecipients({
      targetAudience,
      selectedCustomerIds,
      deliveryAreaMaxKm,
      deliveryAreaKeyword,
    });

    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.get('/campaigns', async (_req, res, next) => {
  try {
    const campaigns = await SmsCampaign.find()
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ campaigns });
  } catch (err) {
    return next(err);
  }
});

router.post('/campaigns', async (req, res, next) => {
  try {
    const {
      title = '',
      category = 'festival',
      festivalKey = '',
      message = '',
      dltTemplateId = '',
      targetAudience = 'all_opted_in',
      selectedCustomerIds = [],
      deliveryAreaMaxKm = 3,
      deliveryAreaKeyword = '',
      mode = 'send_now',
      scheduledAt = null,
      submissionKey = '',
    } = req.body || {};

    const cleanTitle = String(title).trim();
    const cleanMessage = String(message).trim();
    const cleanSubmissionKey = String(submissionKey || '').trim();

    if (!cleanTitle || cleanTitle.length > 140) {
      return res.status(400).json({ message: 'Campaign title is required (max 140 characters).' });
    }
    if (!cleanMessage || cleanMessage.length > 640) {
      return res.status(400).json({ message: 'SMS message body is required (max 640 characters).' });
    }
    if (!['all_opted_in', 'selected', 'delivery_area'].includes(targetAudience)) {
      return res.status(400).json({ message: 'Invalid target audience selection.' });
    }
    if (!['festival', 'new_product', 'discount', 'announcement'].includes(category)) {
      return res.status(400).json({ message: 'Invalid campaign category.' });
    }

    // Prevent duplicate campaign sends on double clicks / retries
    if (cleanSubmissionKey) {
      const existing = await SmsCampaign.findOne({ submissionKey: cleanSubmissionKey });
      if (existing) {
        return res.json({
          deduplicated: true,
          configured: existing.status !== 'unconfigured',
          campaign: existing,
        });
      }
    }

    const resolved = await resolveTargetRecipients({
      targetAudience,
      selectedCustomerIds,
      deliveryAreaMaxKm,
      deliveryAreaKeyword,
    });

    if (resolved.recipients.length === 0) {
      return res.status(400).json({
        message:
          'No opted-in recipients matched your selection. Only customers who explicitly opted in can receive promotional SMS.',
        excludedNonOptInCount: resolved.excludedNonOptInCount,
      });
    }

    let parsedScheduleDate = null;
    if (mode === 'schedule') {
      parsedScheduleDate = new Date(scheduledAt);
      if (!scheduledAt || Number.isNaN(parsedScheduleDate.getTime())) {
        return res.status(400).json({ message: 'Please provide a valid future date and time to schedule the message.' });
      }
      if (parsedScheduleDate.getTime() < Date.now() - 5000) {
        return res.status(400).json({ message: 'Scheduled time must be in the future.' });
      }
    }

    const configStatus = getSmsConfigStatus(String(dltTemplateId || '').trim());

    const campaign = await SmsCampaign.create({
      title: cleanTitle,
      category,
      festivalKey: String(festivalKey || ''),
      message: cleanMessage,
      dltTemplateId: String(dltTemplateId || '').trim(),
      targetAudience,
      selectedCustomerIds: targetAudience === 'selected' ? selectedCustomerIds : [],
      deliveryAreaMaxKm:
        deliveryAreaMaxKm === '' || deliveryAreaMaxKm === null || deliveryAreaMaxKm === undefined
          ? 3
          : Number(deliveryAreaMaxKm),
      deliveryAreaKeyword: String(deliveryAreaKeyword || '').trim(),
      status: mode === 'schedule' ? 'scheduled' : 'sending',
      scheduledAt: mode === 'schedule' ? parsedScheduleDate : null,
      recipientCount: resolved.recipients.length,
      excludedNonOptInCount: resolved.excludedNonOptInCount,
      provider: configStatus.provider,
      ...(cleanSubmissionKey ? { submissionKey: cleanSubmissionKey } : {}),
      recipients: resolved.recipients.map((r) => ({
        customer: r.customer,
        name: r.name,
        phone: r.phone,
        status: 'pending',
      })),
      createdBy: req.user._id,
      createdByName: req.user.name,
    });

    if (mode === 'schedule') {
      return res.status(201).json({
        configured: configStatus.configured,
        configWarning: configStatus.configured ? '' : configStatus.message,
        campaign,
      });
    }

    const dispatchResult = await executeCampaignDispatch(campaign);
    if (!dispatchResult.configured) {
      return res.status(503).json({
        configured: false,
        message: dispatchResult.error,
        campaign: dispatchResult.campaign,
      });
    }

    return res.status(201).json({
      configured: true,
      campaign: dispatchResult.campaign,
    });
  } catch (err) {
    if (err?.code === 11000 && err?.keyPattern?.submissionKey) {
      const existing = await SmsCampaign.findOne({
        submissionKey: String(req.body?.submissionKey || '').trim(),
      });
      if (existing) {
        return res.json({
          deduplicated: true,
          configured: existing.status !== 'unconfigured',
          campaign: existing,
        });
      }
    }
    return next(err);
  }
});

router.post('/campaigns/:id/send', async (req, res, next) => {
  try {
    const campaign = await SmsCampaign.findById(req.params.id);
    if (!campaign) {
      return res.status(404).json({ message: 'SMS campaign not found.' });
    }
    if (['sent', 'sending', 'cancelled'].includes(campaign.status)) {
      return res.status(409).json({
        message: `Campaign cannot be resent from '${campaign.status}' state.`,
      });
    }

    campaign.status = 'sending';
    campaign.scheduledAt = null;
    await campaign.save();

    const dispatchResult = await executeCampaignDispatch(campaign);
    if (!dispatchResult.configured) {
      return res.status(503).json({
        configured: false,
        message: dispatchResult.error,
        campaign: dispatchResult.campaign,
      });
    }

    return res.json({
      configured: true,
      campaign: dispatchResult.campaign,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/campaigns/:id/cancel', async (req, res, next) => {
  try {
    const campaign = await SmsCampaign.findById(req.params.id);
    if (!campaign) {
      return res.status(404).json({ message: 'SMS campaign not found.' });
    }
    if (campaign.status !== 'scheduled') {
      return res.status(400).json({ message: 'Only scheduled campaigns can be cancelled.' });
    }

    campaign.status = 'cancelled';
    await campaign.save();
    return res.json({ campaign });
  } catch (err) {
    return next(err);
  }
});

export async function processDueSmsCampaigns() {
  const now = new Date();
  const dueCampaigns = await SmsCampaign.find({
    status: 'scheduled',
    scheduledAt: { $lte: now },
  }).limit(10);

  for (const campaign of dueCampaigns) {
    const claimed = await SmsCampaign.findOneAndUpdate(
      { _id: campaign._id, status: 'scheduled' },
      { $set: { status: 'sending' } },
      { new: true }
    );
    if (claimed) {
      await executeCampaignDispatch(claimed);
    }
  }
}

export default router;


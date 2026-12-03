/**
 * TRAI / DLT-compliant bulk SMS provider service for India (MSG91 or Twilio).
 *
 * IMPORTANT: Never simulates delivery. If required provider credentials or DLT
 * registration fields are missing, returns configured: false and refuses to mark
 * any message as sent.
 */

export const FESTIVAL_AND_OFFER_TEMPLATES = [
  {
    id: 'diwali',
    category: 'festival',
    festivalKey: 'diwali',
    title: 'Diwali Festive Offer',
    message:
      'Happy Diwali! Diwali essentials, sweets, dry fruits, and festive grocery items are now available at Mahesh Kirana and General Store. Order online for home delivery!',
  },
  {
    id: 'holi',
    category: 'festival',
    festivalKey: 'holi',
    title: 'Holi Celebration Specials',
    message:
      'Happy Holi from Mahesh Kirana and General Store! Festive snacks, thandai, dry fruits, and herbal colours are now in stock. Order online for fast delivery within 3 km.',
  },
  {
    id: 'eid',
    category: 'festival',
    festivalKey: 'eid',
    title: 'Eid Mubarak Specials',
    message:
      'Eid Mubarak! Dry fruits, vermicelli, pure ghee, and festive groceries are fresh in stock at Mahesh Kirana and General Store. Order online or collect at the shop.',
  },
  {
    id: 'christmas',
    category: 'festival',
    festivalKey: 'christmas',
    title: 'Christmas & New Year Offers',
    message:
      'Season’s Greetings from Mahesh Kirana and General Store! Chocolates, cakes, snacks, and party beverages are now available with festive discounts. Order online today!',
  },
  {
    id: 'ganesh_chaturthi',
    category: 'festival',
    festivalKey: 'ganesh_chaturthi',
    title: 'Ganesh Chaturthi Essentials',
    message:
      'Ganpati Bappa Morya! Modak ingredients, coconut, jaggery, pure ghee, and puja samagri are ready at Mahesh Kirana and General Store. Order online for doorstep delivery.',
  },
  {
    id: 'new_products',
    category: 'new_product',
    festivalKey: 'other',
    title: 'New Products Now Available',
    message:
      'Fresh arrivals at Mahesh Kirana and General Store! Check out newly stocked groceries, dairy, and household essentials online with live stock availability.',
  },
  {
    id: 'special_discount',
    category: 'discount',
    festivalKey: 'other',
    title: 'Special Weekend Discount',
    message:
      'Special savings at Mahesh Kirana and General Store! Enjoy fresh discounts on daily staples, cooking oils, and snacks. Order online within 3 km or pick up at the store.',
  },
  {
    id: 'store_announcement',
    category: 'announcement',
    festivalKey: 'other',
    title: 'Store Timing & Delivery Update',
    message:
      'Update from Mahesh Kirana and General Store: We are open and delivering fresh groceries within 3 km of our shop. Order online or via WhatsApp!',
  },
];

export function getSmsConfigStatus(overrideDltTemplateId = '') {
  const explicitProvider = String(process.env.SMS_PROVIDER || '').toLowerCase().trim();
  const hasMsg91 = Boolean(process.env.MSG91_AUTH_KEY);
  const hasTwilio = Boolean(process.env.TWILIO_ACCOUNT_SID || process.env.TWILIO_AUTH_TOKEN);

  let provider = 'none';
  if (explicitProvider === 'msg91' || (!explicitProvider && hasMsg91)) {
    provider = 'msg91';
  } else if (explicitProvider === 'twilio' || (!explicitProvider && hasTwilio)) {
    provider = 'twilio';
  }

  const dltEntityId = String(process.env.DLT_ENTITY_ID || '').trim();
  const dltTemplateId = String(
    overrideDltTemplateId || process.env.MSG91_DLT_TE_ID || process.env.DLT_TEMPLATE_ID || ''
  ).trim();
  const senderId = String(
    process.env.MSG91_SENDER_ID || process.env.SMS_SENDER_ID || 'MKIRAN'
  ).trim();

  if (provider === 'none') {
    return {
      configured: false,
      provider: 'unconfigured',
      senderId,
      dltConfigured: false,
      missing: ['SMS_PROVIDER (msg91 or twilio)', 'Provider API credentials', 'DLT_ENTITY_ID', 'DLT_TEMPLATE_ID'],
      message:
        'SMS provider credentials and Indian TRAI DLT registration IDs are not configured yet. Configure MSG91 or Twilio in server/.env to enable live SMS sending.',
    };
  }

  if (provider === 'msg91') {
    const missing = [];
    if (!process.env.MSG91_AUTH_KEY) missing.push('MSG91_AUTH_KEY');
    if (!process.env.MSG91_SENDER_ID) missing.push('MSG91_SENDER_ID');
    if (!dltEntityId) missing.push('DLT_ENTITY_ID');
    if (!dltTemplateId) missing.push('MSG91_DLT_TE_ID / DLT_TEMPLATE_ID');

    return {
      configured: missing.length === 0,
      provider: 'msg91',
      senderId,
      dltConfigured: Boolean(dltEntityId && dltTemplateId),
      missing,
      message:
        missing.length === 0
          ? 'MSG91 + TRAI DLT SMS sending is configured and ready.'
          : `MSG91 SMS configuration incomplete. Missing: ${missing.join(', ')}.`,
    };
  }

  // Twilio provider
  const missing = [];
  if (!process.env.TWILIO_ACCOUNT_SID) missing.push('TWILIO_ACCOUNT_SID');
  if (!process.env.TWILIO_AUTH_TOKEN) missing.push('TWILIO_AUTH_TOKEN');
  if (!process.env.TWILIO_FROM_NUMBER) missing.push('TWILIO_FROM_NUMBER');
  if (!dltEntityId) missing.push('DLT_ENTITY_ID');

  return {
    configured: missing.length === 0,
    provider: 'twilio',
    senderId: process.env.TWILIO_FROM_NUMBER || senderId,
    dltConfigured: Boolean(dltEntityId),
    missing,
    message:
      missing.length === 0
        ? 'Twilio SMS sending is configured and ready.'
        : `Twilio SMS configuration incomplete. Missing: ${missing.join(', ')}.`,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendBatchViaMsg91({ phones, message, dltTemplateId, senderId }) {
  const authKey = process.env.MSG91_AUTH_KEY;
  const endpoint = 'https://control.msg91.com/api/v5/flow/';

  const results = [];
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        authkey: authKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        template_id: dltTemplateId,
        sender: senderId,
        short_url: '0',
        mobiles: phones.map((p) => `91${p}`).join(','),
        VAR1: message,
      }),
    });

    const data = await res.json().catch(() => ({}));
    const ok = res.ok && data?.type !== 'error';
    for (const phone of phones) {
      results.push({
        phone,
        status: ok ? 'sent' : 'failed',
        providerMessageId: ok ? String(data?.request_id || '') : '',
        error: ok ? '' : String(data?.message || `MSG91 HTTP ${res.status}`),
      });
    }
  } catch (err) {
    for (const phone of phones) {
      results.push({
        phone,
        status: 'failed',
        providerMessageId: '',
        error: err?.message || 'Network error calling MSG91',
      });
    }
  }
  return results;
}

async function sendSingleViaTwilio({ phone, message }) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;

  try {
    const body = new URLSearchParams({
      To: `+91${phone}`,
      From: from,
      Body: message,
    });
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.sid) {
      return { phone, status: 'sent', providerMessageId: data.sid, error: '' };
    }
    return {
      phone,
      status: 'failed',
      providerMessageId: '',
      error: data?.message || `Twilio HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      phone,
      status: 'failed',
      providerMessageId: '',
      error: err?.message || 'Network error calling Twilio',
    };
  }
}

/**
 * Dispatches promotional SMS messages in rate-limited batches via configured provider.
 * Refuses to simulate delivery when credentials or DLT IDs are missing.
 */
export async function dispatchSmsBatches({ recipients, message, dltTemplateId = '' }) {
  const config = getSmsConfigStatus(dltTemplateId);
  if (!config.configured) {
    return {
      configured: false,
      provider: config.provider,
      error: config.message,
      results: recipients.map((r) => ({
        phone: r.phone,
        status: 'unconfigured',
        providerMessageId: '',
        error: config.message,
      })),
    };
  }

  const batchSize = Math.max(1, Math.min(50, Number(process.env.SMS_BATCH_SIZE || 20)));
  const batchDelayMs = Math.max(0, Number(process.env.SMS_BATCH_DELAY_MS || 250));
  const resolvedTemplateId = String(
    dltTemplateId || process.env.MSG91_DLT_TE_ID || process.env.DLT_TEMPLATE_ID || ''
  ).trim();

  const allResults = [];
  for (let i = 0; i < recipients.length; i += batchSize) {
    const batch = recipients.slice(i, i + batchSize);
    if (config.provider === 'msg91') {
      const batchRes = await sendBatchViaMsg91({
        phones: batch.map((b) => b.phone),
        message,
        dltTemplateId: resolvedTemplateId,
        senderId: config.senderId,
      });
      allResults.push(...batchRes);
    } else if (config.provider === 'twilio') {
      const batchRes = await Promise.all(
        batch.map((r) => sendSingleViaTwilio({ phone: r.phone, message }))
      );
      allResults.push(...batchRes);
    }

    if (i + batchSize < recipients.length && batchDelayMs > 0) {
      await sleep(batchDelayMs);
    }
  }

  return {
    configured: true,
    provider: config.provider,
    error: '',
    results: allResults,
  };
}


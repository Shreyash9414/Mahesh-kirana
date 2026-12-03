/**
 * Modular WhatsApp integration service.
 * Uses Click-to-Chat (wa.me) on the client by default, and supports automated
 * WhatsApp Business Platform Cloud API messages when WHATSAPP_PHONE_NUMBER_ID
 * and WHATSAPP_ACCESS_TOKEN are configured in environment variables.
 */
export function isWhatsAppCloudConfigured() {
  return Boolean(
    process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN
  );
}

export function getWhatsAppProviderMode() {
  return isWhatsAppCloudConfigured() ? 'cloud_api' : 'click_to_chat';
}

export async function sendWhatsAppCloudMessage({ toPhone, bodyText }) {
  if (!isWhatsAppCloudConfigured() || !toPhone || process.env.NODE_ENV === 'test') {
    return { sent: false, mode: getWhatsAppProviderMode() };
  }

  const cleanDigits = String(toPhone).replace(/\D/g, '');
  const intlPhone = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
  const endpoint = `https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: intlPhone,
        type: 'text',
        text: { body: bodyText },
      }),
    });
    return { sent: res.ok, mode: 'cloud_api', status: res.status };
  } catch {
    return { sent: false, mode: 'cloud_api' };
  }
}


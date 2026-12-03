/**
 * Normalizes an Indian mobile number to 10 digits (starting with 6-9).
 * Returns null if invalid.
 */
export function normalizeIndianPhone(input) {
  if (!input && input !== 0) return null;
  const digits = String(input).replace(/\D/g, '');
  let normalized = digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    normalized = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    normalized = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export function formatIndianPhone(tenDigitPhone) {
  const clean = normalizeIndianPhone(tenDigitPhone);
  if (!clean) return String(tenDigitPhone || '');
  return `+91 ${clean.slice(0, 5)} ${clean.slice(5)}`;
}


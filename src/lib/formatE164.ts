/**
 * Normalizes US/Canada (and already-prefixed international) phone numbers to E.164 (+1XXXXXXXXXX).
 * Returns null if the input cannot be formatted into a valid E.164 number.
 */
export function formatE164(phone?: string | null): string | null {
  if (!phone) return null;

  // Strip extensions like "x123" or "ext. 45" before extracting digits
  const withoutExt = phone.split(/(?:ext\.?|x)\s*\d+/i)[0].trim();
  const digits = withoutExt.replace(/\D/g, "");

  // Standard 10-digit US/Canada number -> +1XXXXXXXXXX
  if (digits.length === 10) {
    return `+1${digits}`;
  }

  // 11-digit US/Canada number starting with 1 -> +1XXXXXXXXXX
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }

  // Already has a leading '+' and a valid international digit count (E.164 allows 8–15 digits)
  if (withoutExt.startsWith("+") && digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }

  return null;
}
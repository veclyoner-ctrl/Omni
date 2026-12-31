/** Normalize a phone number for wa.me links (digits only, international format). */
export function cleanWaPhone(raw: string): string {
  const trimmed = (raw || "").trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (trimmed.startsWith("+")) return digits;
  if (digits.startsWith("0")) return `92${digits.slice(1)}`;
  return digits;
}

/** wa.me needs a full international number: 10-15 digits, never starting with 0. */
export function isValidWaPhone(raw: string): boolean {
  const clean = cleanWaPhone(raw);
  return /^[1-9]\d{9,14}$/.test(clean);
}

export function buildWaLink(rawPhone: string, message: string): string {
  const clean = cleanWaPhone(rawPhone);
  const text = encodeURIComponent(message || "");
  return text ? `https://wa.me/${clean}?text=${text}` : `https://wa.me/${clean}`;
}

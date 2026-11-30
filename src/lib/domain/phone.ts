const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export function normalizeDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[\s\-().]/g, "");
}

// موبايل مصري: 11 رقم ويبدأ بـ 01، أو دولي يبدأ بـ +20 ويكمل بـ 1 و9 أرقام
export function isEgyptianMobile(value: string): boolean {
  return /^(01\d{9}|\+201\d{9})$/.test(normalizeDigits(value));
}

// 010... و +2010... و 2010... يبقوا نفس المفتاح عشان المطابقة
export function canonicalMobile(value: string): string {
  let digits = normalizeDigits(value).replace(/^\+/, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("20") && digits.length === 12) return `0${digits.slice(2)}`;
  return digits;
}

// رقم واتساب دولي من غير + : 01012345678 -> 201012345678
export function toWhatsAppNumber(value: string): string {
  const digits = normalizeDigits(value).replace(/^\+/, "");
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `20${digits.slice(1)}`;
  return digits;
}

export function whatsAppLink(phone: string, text: string): string {
  return `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(text)}`;
}

// 0100 000 0000
export function formatPhone(value: string): string {
  const digits = normalizeDigits(value);
  if (/^01\d{9}$/.test(digits)) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return value;
}

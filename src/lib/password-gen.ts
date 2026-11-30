// توليد باسورد للفني: من غير الحروف المتشابهة (0/O و1/l/I). بيشتغل في المتصفح بـ crypto.getRandomValues.
const LOWER = "abcdefghijkmnpqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const ALL = LOWER + UPPER + DIGITS;

type RandomSource = (length: number) => Uint8Array;

function browserRandom(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

// اختيار رقم من 0 لحد max-1 من غير انحياز (رفض القيم اللي بتعمل modulo bias)
function pick(max: number, random: RandomSource): number {
  const limit = 256 - (256 % max);
  for (;;) {
    const bytes = random(16);
    for (const byte of bytes) {
      if (byte < limit) return byte % max;
    }
  }
}

export function generatePassword(length = 12, random: RandomSource = browserRandom): string {
  const size = Math.max(length, 8);
  const chars = [
    LOWER[pick(LOWER.length, random)],
    UPPER[pick(UPPER.length, random)],
    DIGITS[pick(DIGITS.length, random)],
  ];
  while (chars.length < size) chars.push(ALL[pick(ALL.length, random)]);
  // خلط Fisher-Yates عشان الحروف المضمونة ماتبقاش دايمًا في الأول
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = pick(i + 1, random);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

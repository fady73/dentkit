// جمع الأعداد بالعربي (العامية المصرية) عشان منكتبش "3 دكتور" أو "1 حالات".
// القاعدة: 1 مفرد، 2 مثنى، 3–10 جمع، 11+ مفرد مع الرقم. وزي العربي الفصيح، بنبص على آخر رقمين (103 = جمع، 111 = مفرد).

export type ArabicNoun = {
  /** المفرد: دكتور */
  one: string;
  /** المثنى من غير رقم: دكتورين */
  two: string;
  /** الجمع (3–10): دكاترة */
  few: string;
  /** "واحد" أو "واحدة" حسب النوع */
  oneSuffix?: string;
};

export const NOUNS = {
  doctor: { one: "دكتور", two: "دكتورين", few: "دكاترة", oneSuffix: "واحد" },
  order: { one: "طلب", two: "طلبين", few: "طلبات", oneSuffix: "واحد" },
  case: { one: "حالة", two: "حالتين", few: "حالات", oneSuffix: "واحدة" },
  day: { one: "يوم", two: "يومين", few: "أيام", oneSuffix: "واحد" },
  tooth: { one: "سنة", two: "سنتين", few: "سنان", oneSuffix: "واحدة" },
  unit: { one: "وحدة", two: "وحدتين", few: "وحدات", oneSuffix: "واحدة" },
  file: { one: "ملف", two: "ملفين", few: "ملفات", oneSuffix: "واحد" },
  payment: { one: "دفعة", two: "دفعتين", few: "دفعات", oneSuffix: "واحدة" },
} as const satisfies Record<string, ArabicNoun>;

type PluralForm = "one" | "two" | "few" | "other";

function formOf(n: number): PluralForm {
  const abs = Math.abs(Math.trunc(n));
  if (abs === 1) return "one";
  if (abs === 2) return "two";
  const lastTwo = abs % 100;
  if (lastTwo >= 3 && lastTwo <= 10) return "few";
  return "other";
}

/**
 * العدد مع الاسم كجملة كاملة: 1 → "دكتور واحد"، 2 → "دكتورين"، 3 → "3 دكاترة"، 11 → "11 دكتور"، 0 → "0 دكتور".
 * لو `bare` = true المفرد بيبقى "دكتور" من غير "واحد".
 */
export function formatCount(n: number, noun: ArabicNoun, options: { bare?: boolean } = {}): string {
  const form = formOf(n);
  if (form === "one") return options.bare || !noun.oneSuffix ? noun.one : `${noun.one} ${noun.oneSuffix}`;
  if (form === "two") return noun.two;
  if (form === "few") return `${n} ${noun.few}`;
  return `${n} ${noun.one}`;
}

/**
 * الاسم اللي بيتكتب بعد رقم معروض لوحده (زي الرقم الكبير في الكروت): 3 → "حالات"، 1 و2 و11 → "حالة".
 */
export function unitAr(n: number, noun: ArabicNoun): string {
  return formOf(n) === "few" ? noun.few : noun.one;
}

// سعر الطلب = سعر الدكتور لو موجود، وإلا سعر المعمل الافتراضي.
// السعر بيتسجل على الطلب وقت التسجيل (جدول order_pricing)، وتغيير الأسعار بعد كده ما بيلمسش الطلبات القديمة.

export function resolvePrice(input: {
  doctorPrice: number | null | undefined;
  defaultPrice: number;
}): number {
  return input.doctorPrice == null ? input.defaultPrice : input.doctorPrice;
}

export type PriceInput = { ok: true; value: number | null } | { ok: false; error: string };

// خانة السعر: فاضية = استخدم الافتراضي (null)
export function parsePriceInput(raw: string): PriceInput {
  const cleaned = raw
    .trim()
    .replace(/,/g, "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (cleaned === "") return { ok: true, value: null };
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) {
    return { ok: false, error: "اكتب سعر صحيح (رقم من صفر أو أكتر)." };
  }
  if (value > 1_000_000) {
    return { ok: false, error: "السعر كبير جداً." };
  }
  return { ok: true, value: Math.round(value * 100) / 100 };
}

// ============ أنواع الشغل: طريقة الحساب ============

export const UNIT_TYPES = ["per_tooth", "per_case", "per_jaw"] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export const UNIT_TYPE_LABELS: Record<UnitType, string> = {
  per_tooth: "بالسن",
  per_case: "بالحالة",
  per_jaw: "بالفك",
};

export function isUnitType(value: unknown): value is UnitType {
  return typeof value === "string" && (UNIT_TYPES as readonly string[]).includes(value);
}

// الأسنان العلوية في FDI بتبدأ برقم 1 أو 2 (يمين وشمال) أو 5 أو 6 (لبن). الباقي فك سفلي.
const UPPER_QUADRANTS = new Set(["1", "2", "5", "6"]);

// نفس منطق order_quantity في قاعدة البيانات (migration 028). لازم يفضلوا متطابقين.
export function orderQuantity(input: {
  unitType: UnitType;
  includePontics: boolean;
  teeth: readonly string[];
  pontics: readonly string[];
}): number {
  if (input.unitType === "per_case") return 1;
  if (input.unitType === "per_jaw") {
    const jaws = new Set(input.teeth.map((tooth) => (UPPER_QUADRANTS.has(tooth[0]) ? "upper" : "lower")));
    return Math.max(1, jaws.size);
  }
  const pontics = input.includePontics ? input.pontics.length : 0;
  return Math.max(1, input.teeth.length + pontics);
}

// ============ قراءة السعر من جدول order_pricing (embed من PostgREST) ============

export type EmbeddedPricing = {
  unit_price?: number | string | null;
  total_price?: number | string | null;
  cost?: number | string | null;
  pricing_mode?: string | null;
  price_note?: string | null;
};

// PostgREST بيرجّع الـ embed object أو array أو null حسب الـ relation
export function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export function pricingOf(value: unknown): EmbeddedPricing | null {
  return one<EmbeddedPricing>(value as EmbeddedPricing | EmbeddedPricing[] | null | undefined);
}

export function totalOf(value: unknown): number {
  return Number(pricingOf(value)?.total_price ?? 0);
}

export function costOf(value: unknown): number {
  return Number(pricingOf(value)?.cost ?? 0);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

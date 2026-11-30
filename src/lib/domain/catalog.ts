export const PROCEDURE_CODES = [
  "crown_zirconia",
  "temp_crown",
  "inlay",
  "veneer",
  "bridge",
  "implant",
  "partial_denture",
  "full_denture",
  "ortho_appliance",
  "other",
] as const;

export type ProcedureCode = (typeof PROCEDURE_CODES)[number];

export const SHADES = ["A1", "A2", "A3", "A3.5", "B1", "B2", "C1", "D2", "غير محدد"] as const;

/**
 * مرجع تقريبي لدرجات VITA Classical عشان المستخدم يشوف اللون قدامه.
 * الألوان على الشاشة تقريبية، والمرجع الفعلي هو دليل الألوان المادي.
 */
export const SHADE_INFO: Record<string, { color: string; group: string }> = {
  A1: { color: "#F1E3C9", group: "بني محمر، فاتح" },
  A2: { color: "#E7D1A9", group: "بني محمر، طبيعي" },
  A3: { color: "#DDBF8F", group: "بني محمر، أغمق" },
  "A3.5": { color: "#D2AD79", group: "بني محمر، غامق" },
  B1: { color: "#F3E8D2", group: "أصفر محمر، فاتح جداً" },
  B2: { color: "#EBDAB3", group: "أصفر محمر، فاتح" },
  C1: { color: "#D9CCB2", group: "رمادي، فاتح" },
  D2: { color: "#DCCBB3", group: "رمادي محمر" },
};

export function isShade(value: string): boolean {
  return (SHADES as readonly string[]).includes(value);
}

export const PAYMENT_METHODS = ["cash", "transfer", "instapay", "vodafone_cash"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

// الطرق اللي بتتسجل بيها الدفعة المتأكدة من إيصال الدكتور (bank_transfer وother) مش بتتدخل يدوي
export type StoredPaymentMethod = PaymentMethod | "bank_transfer" | "other";

export const PAYMENT_METHOD_LABELS: Record<StoredPaymentMethod, string> = {
  cash: "نقدي",
  transfer: "تحويل",
  instapay: "إنستاباي",
  vodafone_cash: "فودافون كاش",
  bank_transfer: "تحويل بنكي",
  other: "أخرى",
};

/** اسم الطريقة للعرض: other بتعرض الاسم اللي كتبه الدكتور */
export function paymentMethodName(method: string, label?: string | null): string {
  if (method === "other") return label?.trim() || PAYMENT_METHOD_LABELS.other;
  return PAYMENT_METHOD_LABELS[method as StoredPaymentMethod] ?? method;
}

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value);
}

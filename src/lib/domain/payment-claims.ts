// قواعد إيصالات التحويل (payment_claims): الطرق، اسم الطريقة، تاريخ التحويل، سبب الرفض، وفلاتر صفحة التحويلات.
// الحدود هنا لازم تفضل زي supabase/migrations/038_payment_transfers.sql.
import { addDays, isValidIsoDate, monthBounds, monthKeyOf } from "@/lib/domain/dates";

export const CLAIM_METHODS = ["instapay", "vodafone_cash", "bank_transfer", "other"] as const;
export type ClaimMethod = (typeof CLAIM_METHODS)[number];

export const CLAIM_METHOD_LABELS: Record<ClaimMethod, string> = {
  instapay: "إنستاباي",
  vodafone_cash: "فودافون كاش",
  bank_transfer: "تحويل بنكي",
  other: "أخرى",
};

export function isClaimMethod(value: string): value is ClaimMethod {
  return (CLAIM_METHODS as readonly string[]).includes(value);
}

export const CLAIM_STATUSES = ["pending", "confirmed", "rejected"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  pending: "في انتظار التأكيد",
  confirmed: "اتأكد",
  rejected: "مرفوض",
};

export function isClaimStatus(value: string): value is ClaimStatus {
  return (CLAIM_STATUSES as readonly string[]).includes(value);
}

export const METHOD_LABEL_MIN = 2;
export const METHOD_LABEL_MAX = 40;
export const REJECT_REASON_MIN = 3;
export const REJECT_REASON_MAX = 200;
export const TRANSFER_DATE_MAX_AGE_DAYS = 60;
/** أقصى عدد إيصالات معلّقة لدكتور واحد (حماية من الإغراق عن طريق اللينك العام) */
export const MAX_PENDING_PER_DOCTOR = 10;
/** اقتراحات سريعة لسبب الرفض */
export const REJECT_REASON_PRESETS = ["الصورة مش واضحة", "المبلغ مش مطابق", "التحويل مش واصل"] as const;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** اسم الطريقة: إجباري (2 لـ 40 حرف) لو الطريقة other، وفاضي في الباقي */
export function validateMethodLabel(method: ClaimMethod, raw: string): Result<string | null> {
  const value = raw.replace(/\s+/g, " ").trim();
  if (method !== "other") return { ok: true, value: null };
  if (value.length < METHOD_LABEL_MIN) return { ok: false, error: "اكتب اسم طريقة الدفع (حرفين على الأقل)." };
  if (value.length > METHOD_LABEL_MAX) return { ok: false, error: `اسم الطريقة لازم يكون ${METHOD_LABEL_MAX} حرف أو أقل.` };
  return { ok: true, value };
}

/** تاريخ التحويل اختياري: لو اتكتب لازم يكون تاريخ صحيح، مش في المستقبل، ومن آخر 60 يوم */
export function validateTransferredOn(raw: string, today: string): Result<string | null> {
  if (!raw) return { ok: true, value: null };
  if (!isValidIsoDate(raw)) return { ok: false, error: "تاريخ التحويل مش صحيح." };
  if (raw > today) return { ok: false, error: "تاريخ التحويل مينفعش يكون في المستقبل." };
  if (raw < addDays(today, -TRANSFER_DATE_MAX_AGE_DAYS)) {
    return { ok: false, error: `تاريخ التحويل لازم يكون خلال آخر ${TRANSFER_DATE_MAX_AGE_DAYS} يوم.` };
  }
  return { ok: true, value: raw };
}

/** سبب الرفض إجباري ويظهر للدكتور */
export function validateRejectReason(raw: string): Result<string> {
  const value = raw.replace(/\s+/g, " ").trim();
  if (value.length < REJECT_REASON_MIN) return { ok: false, error: "اكتب سبب الرفض (3 حروف على الأقل)." };
  return { ok: true, value: value.slice(0, REJECT_REASON_MAX) };
}

/** تاريخ الدفعة عند التأكيد: اللي المالك اختاره، وإلا تاريخ التحويل، وإلا النهارده */
export function defaultPaidOn(transferredOn: string | null | undefined, today: string): string {
  return transferredOn && isValidIsoDate(transferredOn) && transferredOn <= today ? transferredOn : today;
}

/** تاريخ الدفعة اللي المالك كتبه: صحيح، مش في المستقبل، وخلال سنة */
export function validatePaidOn(raw: string, today: string): Result<string> {
  if (!isValidIsoDate(raw)) return { ok: false, error: "اكتب تاريخ دفعة صحيح." };
  if (raw > today) return { ok: false, error: "تاريخ الدفعة مينفعش يكون في المستقبل." };
  if (raw < addDays(today, -366)) return { ok: false, error: "تاريخ الدفعة أقدم من سنة." };
  return { ok: true, value: raw };
}

// ============ فلاتر صفحة التحويلات ============

export const PERIODS = ["all", "today", "7d", "month", "custom"] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_LABELS: Record<Period, string> = {
  all: "كل الفترات",
  today: "النهارده",
  "7d": "آخر 7 أيام",
  month: "الشهر ده",
  custom: "من تاريخ لتاريخ",
};

export const TRANSFERS_PAGE_SIZE = 20;

export type TransferFilters = {
  status: ClaimStatus | null;
  doctor: string | null;
  method: ClaimMethod | null;
  period: Period;
  /** حدود الفترة (مشمولة). null = من غير حد */
  from: string | null;
  to: string | null;
  page: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RawParams = Record<string, string | string[] | undefined>;

function one(params: RawParams, key: string): string {
  const value = params[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** حدود الفترة من الاختيار. الافتراضي "كل الفترات" عشان ميتخبّاش تحويل معلّق قديم */
export function periodRange(
  period: Period,
  today: string,
  customFrom = "",
  customTo = "",
): { from: string | null; to: string | null } {
  if (period === "today") return { from: today, to: today };
  if (period === "7d") return { from: addDays(today, -6), to: today };
  if (period === "month") {
    const { start } = monthBounds(monthKeyOf(today));
    return { from: start, to: today };
  }
  if (period === "custom") {
    const from = isValidIsoDate(customFrom) ? customFrom : null;
    const to = isValidIsoDate(customTo) ? customTo : null;
    // لو الاتنين بالعكس بنقلبهم بدل ما نرجّع قايمة فاضية
    if (from && to && from > to) return { from: to, to: from };
    return { from, to };
  }
  return { from: null, to: null };
}

export function parseTransferFilters(params: RawParams, today: string): TransferFilters {
  const status = one(params, "status");
  const doctor = one(params, "doctor");
  const method = one(params, "method");
  const periodRaw = one(params, "period");
  const period: Period = (PERIODS as readonly string[]).includes(periodRaw) ? (periodRaw as Period) : "all";
  const { from, to } = periodRange(period, today, one(params, "from"), one(params, "to"));
  const page = Number.parseInt(one(params, "page"), 10);
  return {
    status: isClaimStatus(status) ? status : null,
    doctor: UUID.test(doctor) ? doctor : null,
    method: isClaimMethod(method) ? method : null,
    period,
    from,
    to,
    page: Number.isFinite(page) && page > 0 && page < 10_000 ? page : 1,
  };
}

/** يرجّع الفلاتر كـ query string (من غير الصفحة) للينكات الترقيم */
export function filtersToQuery(filters: TransferFilters): string {
  const query = new URLSearchParams();
  if (filters.status) query.set("status", filters.status);
  if (filters.doctor) query.set("doctor", filters.doctor);
  if (filters.method) query.set("method", filters.method);
  if (filters.period !== "all") query.set("period", filters.period);
  if (filters.period === "custom") {
    if (filters.from) query.set("from", filters.from);
    if (filters.to) query.set("to", filters.to);
  }
  return query.toString();
}

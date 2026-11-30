// طلبات صفحة المعمل (/l/[slug]) بتنزل أوردر حقيقي في /orders أول ما الدكتور يبعت، من غير قبول أو رفض.
// الملف ده منطق صافي (من غير داتابيز) عشان يتختبر: مطابقة الدكتور بالموبايل، نوع الشغل، ملاحظات الطلب، والحدود.
// التنفيذ نفسه (service role) في lab-page-orders-server.ts.

import { addDays } from "@/lib/domain/dates";
import { canonicalMobile } from "@/lib/domain/phone";
import { suggestWorkType } from "@/lib/lab-page";

/** حماية من الإغراق: أقصى عدد طلبات بتتحوّل أوتوماتيك لكل معمل في آخر 24 ساعة. الزيادة بتستنى مراجعة المالك. */
export const LAB_PAGE_DAILY_AUTO_ORDERS = 40;
export const LAB_PAGE_DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;

/** لو الدكتور ما حددش ميعاد تسليم */
export const LAB_PAGE_DEFAULT_DUE_DAYS = 7;

/** نوع الشغل الاحتياطي لو مفيش "أخرى" عند المعمل. المالك يقدر يعدّل اسمه وسعره من أنواع الشغل. */
export const UNSPECIFIED_WORK_TYPE = { code: "lab_page_unspecified", name: "غير محدد — من صفحة المعمل" } as const;
export const OTHER_WORK_TYPE_CODE = "other";

export const LAB_PAGE_ORIGIN_LABEL = "من صفحة المعمل";
export const MISSING_PATIENT_NAME = "غير مذكور";
const NOTES_MAX = 2000;

// ============ الموبايل والدكتور ============

const PERSIAN_DIGITS = /[۰-۹]/g;

/** مفتاح مقارنة الموبايل: +20 / 0020 / 20 / من غير الصفر / أرقام عربي أو فارسي = نفس المفتاح (01xxxxxxxxx) */
export function phoneKey(value: string | null | undefined): string {
  const western = String(value ?? "").replace(PERSIAN_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x06f0));
  const key = canonicalMobile(western);
  if (/^1\d{9}$/.test(key)) return `0${key}`;
  return key;
}

/** اسم للمقارنة بس: من غير "د." أو "دكتور"، والألف والتاء المربوطة والياء موحّدين */
export function doctorNameKey(value: string | null | undefined): string {
  return String(value ?? "")
    .trim()
    .replace(/^(?:د\s*\.|د\s+|دكتور(?:ة)?\s+|dr\.?\s*)\s*/i, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[\u064b-\u0652]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export type DoctorCandidate = {
  id: string;
  lab_id?: string | null;
  name: string;
  phone: string | null;
  created_at: string;
  /** عدد طلباته (لو فيه أكتر من دكتور بنفس الرقم) */
  orders?: number;
  /** آخر طلب ليه */
  last_order_at?: string | null;
};

/** دكاترة نفس المعمل بس اللي موبايلهم (بعد التوحيد) زي موبايل الطلب */
export function matchDoctorsByPhone<T extends DoctorCandidate>(phone: string, doctors: readonly T[], labId: string): T[] {
  const key = phoneKey(phone);
  if (!/^01\d{9}$/.test(key)) return [];
  return doctors.filter((doctor) => (doctor.lab_id == null || doctor.lab_id === labId) && phoneKey(doctor.phone) === key);
}

function byOldest(a: DoctorCandidate, b: DoctorCandidate): number {
  return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
}

/**
 * لو فيه أكتر من دكتور بنفس الرقم: نفس الاسم الأول، وبعدين الأكتر طلبات، وبعدين آخر طلب أحدث، وبعدين الأقدم.
 * null لو مفيش ولا واحد.
 */
export function pickDoctor<T extends DoctorCandidate>(candidates: readonly T[], requestedName: string): T | null {
  if (candidates.length === 0) return null;
  const wanted = doctorNameKey(requestedName);
  const ranked = [...candidates].sort((a, b) => {
    const sameA = wanted !== "" && doctorNameKey(a.name) === wanted ? 1 : 0;
    const sameB = wanted !== "" && doctorNameKey(b.name) === wanted ? 1 : 0;
    if (sameA !== sameB) return sameB - sameA;
    const ordersDiff = (b.orders ?? 0) - (a.orders ?? 0);
    if (ordersDiff) return ordersDiff;
    const lastDiff = (b.last_order_at ?? "").localeCompare(a.last_order_at ?? "");
    if (lastDiff) return lastDiff;
    return byOldest(a, b);
  });
  return ranked[0];
}

/**
 * بعد إضافة دكتور جديد: لو طلبين في نفس اللحظة عملوا نفس الدكتور، الاتنين بيختاروا نفس الواحد (الأقدم)
 * والتاني بيتمسح. ترتيب ثابت عشان الاتنين يوصلوا لنفس النتيجة.
 */
export function raceWinner<T extends DoctorCandidate>(candidates: readonly T[]): T | null {
  return candidates.length ? [...candidates].sort(byOldest)[0] : null;
}

// ============ نوع الشغل ============

export type WorkTypeRow = { code: string; name: string; is_active: boolean };

export type WorkTypeChoice =
  | { code: string; matched: true }
  | { code: string; matched: false }
  /** مفيش "أخرى": السيرفر بيعمل UNSPECIFIED_WORK_TYPE */
  | { code: null; matched: false };

function nameKey(value: string): string {
  const normalized = value
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const aliases: Record<string, string> = {
    تيجان: "تاج",
    اجهزه: "جهاز",
  };
  return normalized
    .split(" ")
    .map((word) => aliases[word] ?? word.replace(/ه$/, ""))
    .join(" ");
}

/** الخدمة المطلوبة → نوع شغل موجود بالاسم (مطابقة تامة، وبعدين أقرب كلمات)، وإلا "أخرى" / غير محدد. عمره ما بيوقف الطلب. */
export function resolveWorkType(services: readonly string[], workTypes: readonly WorkTypeRow[]): WorkTypeChoice {
  const active = workTypes.filter((type) => type.is_active);
  for (const service of services) {
    const exact = active.find((type) => nameKey(type.name) === nameKey(service));
    if (exact) return { code: exact.code, matched: true };
  }
  const suggested = suggestWorkType(services, active);
  if (suggested) return { code: suggested, matched: true };
  const other =
    workTypes.find((type) => type.code === OTHER_WORK_TYPE_CODE) ??
    workTypes.find((type) => type.code === UNSPECIFIED_WORK_TYPE.code);
  if (other) return { code: other.code, matched: false };
  return { code: null, matched: false };
}

// ============ الطلب ============

export type LabPageRequestRow = {
  id: string;
  lab_id: string;
  status: string;
  ref_code: string | null;
  doctor_name: string;
  doctor_phone: string;
  clinic_name: string | null;
  patient_name: string | null;
  patient_age: number | null;
  services: string[] | null;
  teeth: string[] | null;
  shade: string | null;
  due_date: string | null;
  notes: string | null;
  answers: unknown;
  order_id: string | null;
  created_at: string;
};

export function parseAnswers(value: unknown): { label: string; value: string }[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({ label: String(item.label ?? "").trim(), value: String(item.value ?? "").trim() }))
    .filter((item) => item.label && item.value);
}

/** ميعاد التسليم: اللي الدكتور طلبه لو لسه جاي، وإلا افتراضي بعد أسبوع */
export function orderDueDate(requested: string | null, today: string): { date: string; defaulted: boolean } {
  if (requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested >= today) return { date: requested, defaulted: false };
  return { date: addDays(today, LAB_PAGE_DEFAULT_DUE_DAYS), defaulted: true };
}

/**
 * ملاحظات الأوردر: كلام الدكتور + كل اللي كتبه في الفورم بشكل مقروء. من غير موبايل الدكتور،
 * ومن غير الرقم المرجعي للطلب (رقم الطلب الوحيد هو رقم الأوردر).
 */
export function buildOrderNotes(
  request: Pick<LabPageRequestRow, "notes" | "services" | "patient_age" | "clinic_name" | "answers">,
  extra: { dueDefaulted?: boolean; workTypeMatched?: boolean } = {},
): string {
  const lines: string[] = [];
  const doctorNotes = (request.notes ?? "").trim();
  if (doctorNotes) lines.push(doctorNotes, "");
  lines.push(LAB_PAGE_ORIGIN_LABEL);
  const services = (request.services ?? []).filter(Boolean);
  if (services.length) lines.push(`المطلوب: ${services.join("، ")}`);
  if (request.patient_age != null) lines.push(`سن المريض: ${request.patient_age}`);
  if (request.clinic_name) lines.push(`العيادة: ${request.clinic_name}`);
  const answers = parseAnswers(request.answers);
  if (answers.length) {
    lines.push("أسئلة المعمل:");
    for (const answer of answers) lines.push(`- ${answer.label}: ${answer.value}`);
  }
  if (extra.workTypeMatched === false) lines.push("نوع الشغل اتحط «غير محدد» لأن الخدمة ما اتطابقتش مع أنواع الشغل. عدّله.");
  if (extra.dueDefaulted) lines.push(`الدكتور ما حددش ميعاد، فاتحط بعد ${LAB_PAGE_DEFAULT_DUE_DAYS} أيام. عدّله لو محتاج.`);
  const text = lines.join("\n").trim();
  return Array.from(text).length > NOTES_MAX ? `${Array.from(text).slice(0, NOTES_MAX - 1).join("")}…` : text;
}

// ============ الحدود والأسباب ============

export function dailyCapReached(convertedLast24h: number, cap: number = LAB_PAGE_DAILY_AUTO_ORDERS): boolean {
  return Number.isFinite(convertedLast24h) && convertedLast24h >= cap;
}

export type ConvertFailure =
  | "plan_limit"
  | "daily_cap"
  | "feature_off"
  | "doctor_failed"
  | "teeth_missing"
  | "busy"
  | "not_pending"
  | "not_found"
  | "error";

/** أسباب بتحتاج ترقية الباقة (رسالة فيها لينك الاشتراك) */
export function needsUpgrade(reason: ConvertFailure): boolean {
  return reason === "plan_limit" || reason === "feature_off";
}

export function failureMessage(reason: ConvertFailure, context: { limit?: number | null } = {}): string {
  switch (reason) {
    case "plan_limit":
      return `وصلت لحد طلبات باقتك${context.limit ? ` (${context.limit} طلب كل 30 يوم)` : ""}، فالطلب ده ما نزلش أوردر. رقّي الباقة وبعدين اضغط «حوّله لطلب».`;
    case "daily_cap":
      return `طلبات صفحة المعمل في آخر 24 ساعة عدّت ${LAB_PAGE_DAILY_AUTO_ORDERS}، فالطلب ده مستني مراجعتك (حماية من الإغراق).`;
    case "feature_off":
      return "صفحة المعمل مش ضمن باقتك الحالية، فالطلب ما نزلش أوردر. رقّي الباقة وبعدين حوّله.";
    case "doctor_failed":
      return "ما قدرناش نضيف الدكتور أوتوماتيك. أضفه من صفحة الدكاترة وبعدين اضغط «حوّله لطلب».";
    case "teeth_missing":
      return "الطلب ده مفيهوش أسنان محددة. سجّله بإيدك من «طلب جديد» وبعدين اضغط «تجاهله».";
    case "busy":
      return "الطلب ده بيتحوّل دلوقتي. استنى ثواني وحدّث الصفحة.";
    case "not_pending":
      return "الطلب ده اتعالج قبل كده.";
    case "not_found":
      return "الطلب ده مش موجود.";
    default:
      return "حصلت مشكلة وإحنا بنحوّل الطلب. جرّب تاني بعد شوية.";
  }
}

// ============ العرض في /orders (الطلبات اللي محتاجة مراجعة) ============

/** الشكل اللي بيوصل للمتصفح: من غير موبايل الدكتور ولا أسعار ولا الرقم المرجعي (المالك والفني زي بعض) */
export type PendingReviewItem = {
  id: string;
  doctorName: string;
  patientName: string | null;
  services: string[];
  teethCount: number;
  createdAt: string;
};

export function toPendingItem(row: Pick<LabPageRequestRow, "id" | "doctor_name" | "patient_name" | "services" | "teeth" | "created_at">): PendingReviewItem {
  return {
    id: row.id,
    doctorName: row.doctor_name,
    patientName: row.patient_name,
    services: (row.services ?? []).slice(0, 10),
    teethCount: (row.teeth ?? []).length,
    createdAt: row.created_at,
  };
}

/** نص التوست والإشعار: "طلب جديد من د. X" */
export function newOrderToastTitle(doctorName: string): string {
  const name = doctorName.trim().replace(/^د\.?\s*/, "");
  return name ? `طلب جديد من د. ${name}` : "طلب جديد من صفحة المعمل";
}

// قوالب إشعارات المعمل (عربي مصري). دوال صافية من غير داتابيز ولا شبكة، عشان تتختبر بسهولة.
// قواعد ثابتة:
//  * نسخة الفني: مفيش أسعار ولا أرقام تليفون أبدًا (القوالب مش بتقرا مبالغ للفني، وفوق كده بنمسح أي رقم شبه تليفون أو سعر من النص).
//  * العنوان 60 حرف بحد أقصى والنص 160، والرابط داخلي بس.
import { formatEGP } from "@/lib/domain/billing";
import { DOCTOR_REQUESTS_HREF, resolveLegacyInternalUrl } from "@/lib/doctor-requests-url";
import { orderCode } from "@/lib/types";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

// للمالك بس
export const OWNER_ONLY_KINDS = [
  "order_unconfirmed",
  "tech_status",
  "payment_transfer",
  "dues_overdue",
  "plan_limit",
  "subscription_expiring",
  "lab_suspended",
] as const;

// للطاقم (المالك والفنيين حسب النوع). doctor_order: طلب من صفحة المعمل العامة، والمالك والفني بيستلموه.
export const STAFF_KINDS = ["new_order", "doctor_order", "due_digest", "password_changed", "order_assigned"] as const;

export const ALL_KINDS = [...OWNER_ONLY_KINDS, ...STAFF_KINDS] as const;

export type NotifyKind = (typeof ALL_KINDS)[number];
export type NotifyAudience = "owner" | "technician";

export function isNotifyKind(value: unknown): value is NotifyKind {
  return typeof value === "string" && (ALL_KINDS as readonly string[]).includes(value);
}

export function isStaffKind(kind: string): boolean {
  return (STAFF_KINDS as readonly string[]).includes(kind);
}

export const MAX_TITLE = 60;
export const MAX_BODY = 160;
export const MAX_URL = 300;
export const MAX_TAG = 80;

export type NotifyParams = Record<string, string | number | null | undefined>;

export type NotificationContent = {
  title: string;
  body: string;
  url: string;
  tag: string;
  action: string;
};

// ===== أدوات النص =====

// رموز تحكم وتغيير اتجاه النص (بتتستخدم في التلاعب بالعرض)
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

const DIGIT = "[0-9\\u0660-\\u0669\\u06f0-\\u06f9]";
// رقم تليفون: 7 أرقام أو أكتر ورا بعض (ممكن مسافات أو شرطات بينهم، أو + في الأول)
const PHONE_LIKE = new RegExp(`(?:\\+|00)?${DIGIT}(?:[\\s\\-.]?${DIGIT}){6,}`, "g");
// سعر: رقم جنبه عملة (قبله أو بعده)
const AMOUNT_NUM = `${DIGIT}[0-9\\u0660-\\u0669\\u06f0-\\u06f9.,\\u066b\\u066c]*`;
const CURRENCY = "(?:جنيه|جنية|ج\\.\\s?م\\.?|جم|EGP|L\\.?E\\.?)";
const PRICE_AFTER = new RegExp(`${AMOUNT_NUM}\\s*${CURRENCY}(?![\\p{L}])`, "giu");
const PRICE_BEFORE = new RegExp(`(?<![\\p{L}])${CURRENCY}\\s*${AMOUNT_NUM}`, "giu");

/** بتشيل رموز التحكم، وتضغط المسافات، وتقص النص عند max (بنقطة حذف) من غير ما تكسر حرف. */
export function clip(text: unknown, max: number): string {
  const clean = String(text ?? "")
    .replace(CONTROL_CHARS, " ")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(clean);
  if (chars.length <= max) return clean;
  return `${chars.slice(0, Math.max(0, max - 1)).join("").trimEnd()}…`;
}

/** بتمسح أرقام التليفونات والأسعار من نص حر (اسم دكتور، خدمة...) قبل ما يتبعت لفني. */
export function scrubSensitive(text: string): string {
  return text
    .replace(PRICE_AFTER, " ")
    .replace(PRICE_BEFORE, " ")
    .replace(PHONE_LIKE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[·،:\-\s]+|[·،:\-\s]+$/g, "");
}

/** رابط داخلي بس (يبدأ بـ / ومش // ولا \\ ولا بروتوكول). غير كده بيرجّع البديل. */
export function safeInternalUrl(url: unknown, fallback = "/today"): string {
  if (typeof url !== "string") return fallback;
  const value = url.trim();
  if (value.length === 0 || value.length > MAX_URL) return fallback;
  if (!/^\/[^/\\]/.test(value) && value !== "/") return fallback;
  if (/[\u0000-\u001f\u007f\s\\]/.test(value)) return fallback;
  // إشعارات قديمة رابطها /requests (صفحة اتلغت): بتتحوّل لطلبات الدكاترة جوه /orders
  return resolveLegacyInternalUrl(value);
}

function str(params: NotifyParams, key: string, max = 60): string {
  const value = params[key];
  if (value === null || value === undefined) return "";
  return clip(value, max);
}

function num(params: NotifyParams, key: string): number | null {
  const value = params[key];
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function orderUrl(params: NotifyParams): string {
  const id = str(params, "orderId", 80);
  return id ? `/orders/${encodeURIComponent(id)}` : "/orders";
}

function tagOf(kind: string, params: NotifyParams, ...keys: string[]): string {
  const parts = keys.map((key) => str(params, key, 60)).filter(Boolean);
  return clip([kind, ...parts].join("-"), MAX_TAG).replace(/\s/g, "-");
}

const dayWord = (n: number) => (n === 1 ? "يوم" : n === 2 ? "يومين" : n >= 3 && n <= 10 ? "أيام" : "يوم");
const ordersWord = (n: number) => formatCount(n, NOUNS.order);

function doctorLabel(params: NotifyParams): string {
  const name = str(params, "doctorName", 40);
  return name ? `د. ${name.replace(/^د\.?\s*/, "")}` : "دكتور";
}

// ===== القوالب =====

type Draft = { title: string; body: string; url: string; tag: string; action: string };

const BUILDERS: Record<NotifyKind, (p: NotifyParams, audience: NotifyAudience) => Draft> = {
  new_order(p) {
    const patient = str(p, "patientName", 40);
    const kind = str(p, "caseType", 40);
    return {
      title: `طلب جديد من ${doctorLabel(p)}`,
      body: [patient ? `المريض: ${patient}` : "", kind].filter(Boolean).join(" · ") || "اضغط لعرض تفاصيل الطلب.",
      url: orderUrl(p),
      tag: tagOf("new_order", p, "orderId"),
      action: "افتح الطلب",
    };
  },

  // طلب من صفحة المعمل: بينزل أوردر لوحده (url = الأوردر). pending = ما اتحوّلش (حد الباقة مثلًا) ومحتاج مراجعة المالك.
  doctor_order(p) {
    const name = str(p, "name", 40) || str(p, "doctorName", 40);
    const services = str(p, "services", 100);
    const patient = str(p, "patientName", 40);
    const doctor = name ? doctorLabel({ doctorName: name }) : "";
    if (str(p, "pending", 5) === "1") {
      return {
        title: "طلب من صفحة المعمل محتاج مراجعة",
        body: [doctor, services].filter(Boolean).join(" · ") || "الطلب ما نزلش أوردر لوحده. افتحه وحوّله.",
        url: DOCTOR_REQUESTS_HREF,
        tag: tagOf("doctor_order", p, "requestId"),
        action: "راجع الطلب",
      };
    }
    const number = num(p, "orderNumber");
    return {
      title: doctor ? `طلب جديد من ${doctor}` : "طلب جديد من صفحة المعمل",
      body: [number && number > 0 ? `رقم الطلب ${orderCode(number)}` : "", patient ? `المريض: ${patient}` : "", services, "من صفحة المعمل"]
        .filter(Boolean)
        .join(" · "),
      url: str(p, "orderId", 80) ? orderUrl(p) : "/orders",
      tag: tagOf("doctor_order", p, "requestId"),
      action: "افتح الطلب",
    };
  },

  order_assigned(p) {
    const patient = str(p, "patientName", 40);
    const doctor = str(p, "doctorName", 40);
    return {
      title: "اتسندلك طلب جديد",
      body: [doctor ? doctorLabel(p) : "", patient ? `المريض: ${patient}` : ""].filter(Boolean).join(" · ") || "افتح الطلب وشوف التفاصيل.",
      url: orderUrl(p),
      tag: tagOf("order_assigned", p, "orderId"),
      action: "افتح الطلب",
    };
  },

  due_digest(p) {
    const today = num(p, "today") ?? 0;
    const tomorrow = num(p, "tomorrow") ?? 0;
    const late = num(p, "late") ?? 0;
    // طلبات تسليمها بعد بكرة (لحد 3 أيام حسب إعداد المعمل)
    const later = num(p, "later") ?? 0;
    const laterDays = Math.min(3, Math.max(2, num(p, "laterDays") ?? 2));
    const parts = [
      today > 0 ? `${ordersWord(today)} للتسليم النهارده` : "",
      tomorrow > 0 ? `${ordersWord(tomorrow)} للتسليم بكرة` : "",
      later > 0 ? `${ordersWord(later)} للتسليم خلال ${laterDays === 2 ? "يومين" : `${laterDays} أيام`}` : "",
      late > 0 ? `${ordersWord(late)} متأخر` : "",
    ].filter(Boolean);
    return {
      title: "مواعيد التسليم",
      body: parts.length > 0 ? parts.join("، ") : "مفيش طلبات قربت مواعيد تسليمها.",
      url: "/today",
      tag: "due_digest",
      action: "افتح اليوم",
    };
  },

  password_changed(p) {
    const by = str(p, "actorName", 40);
    return {
      title: "اتغيّرت كلمة المرور بتاعتك",
      body: by ? `${by} غيّر كلمة المرور. لو مش متوقع كلّم المالك.` : "لو مش أنت اللي غيّرتها كلّم المالك فورًا.",
      url: "/profile",
      tag: "password_changed",
      action: "افتح حسابي",
    };
  },

  order_unconfirmed(p) {
    const patient = str(p, "patientName", 40);
    const hours = num(p, "hours");
    return {
      title: "طلب مستني تأكيدك",
      body:
        [`طلب ${doctorLabel(p)}`, patient ? `للمريض ${patient}` : "", hours ? `بقاله ${Math.round(hours)} ساعة` : ""]
          .filter(Boolean)
          .join(" ") + " لسه ماتأكدش.",
      url: orderUrl(p),
      tag: tagOf("order_unconfirmed", p, "orderId"),
      action: "راجع الطلب",
    };
  },

  tech_status(p) {
    const tech = str(p, "techName", 40) || "الفني";
    const status = str(p, "statusLabel", 40);
    const patient = str(p, "patientName", 40);
    return {
      title: `${tech} حدّث طلب`,
      body: [patient ? `المريض ${patient}` : "الطلب", status ? `بقى: ${status}` : "اتحدّثت حالته"].join(" · "),
      url: orderUrl(p),
      tag: tagOf("tech_status", p, "orderId"),
      action: "افتح الطلب",
    };
  },

  payment_transfer(p) {
    const amount = num(p, "amount");
    return {
      title: `تحويل جديد من ${doctorLabel(p)}`,
      body: amount && amount > 0 ? `المبلغ ${formatEGP(amount)}. راجع الإيصال وأكّده.` : "راجع الإيصال وأكّده.",
      url: "/payments/transfers",
      tag: tagOf("payment_transfer", p, "transferId"),
      action: "راجع التحويل",
    };
  },

  dues_overdue(p) {
    const amount = num(p, "amount");
    const months = num(p, "months");
    const doctorId = str(p, "doctorId", 80);
    return {
      title: `${doctorLabel(p)} متأخر في الدفع`,
      body:
        [amount && amount > 0 ? `عليه ${formatEGP(amount)}` : "عليه مستحقات", months ? `متأخرة ${months} ${months <= 2 ? "شهر" : "شهور"}` : ""]
          .filter(Boolean)
          .join(" ") + ".",
      url: doctorId ? `/doctors/${encodeURIComponent(doctorId)}` : "/receivables",
      tag: tagOf("dues_overdue", p, "doctorId"),
      action: "كشف الحساب",
    };
  },

  plan_limit(p) {
    const percent = num(p, "percent");
    const resource = str(p, "resource", 30) || "الحد";
    const used = num(p, "used");
    const limit = num(p, "limit");
    return {
      title: percent !== null && percent >= 100 ? `وصلت للحد الأقصى في ${resource}` : `قربت توصل للحد الأقصى في ${resource}`,
      body:
        used !== null && limit !== null
          ? `استخدمت ${used} من ${limit}. لو محتاج أكتر كلّمنا من الدعم الفني ونزوّدهولك.`
          : "لو محتاج أكتر كلّمنا من الدعم الفني ونزوّدهولك.",
      url: "/support",
      tag: tagOf("plan_limit", p, "resource"),
      action: "الدعم الفني",
    };
  },

  subscription_expiring(p) {
    const days = num(p, "daysLeft");
    const plan = str(p, "planName", 30);
    const when =
      days === null ? "قرّب" : days <= 0 ? "خلص النهارده" : days === 1 ? "هيخلص بكرة" : `هيخلص بعد ${days} ${dayWord(days)}`;
    if (num(p, "trial") === 1) {
      const trialWhen =
        days === null ? "قرّبت تخلص" : days <= 0 ? "بتخلص النهارده" : days === 1 ? "بتخلص بكرة" : `بتخلص بعد ${days} ${dayWord(days)}`;
      return {
        title: "التجربة المجانية قرّبت تخلص",
        body: `فترة التجربة ${trialWhen}، وبعدها الحساب هيتقفل. اشترك عشان تكمّل شغلك من غير ما يقف.`,
        url: "/subscription",
        tag: "subscription_expiring",
        action: "اشترك الآن",
      };
    }
    return {
      title: "اشتراكك قرّب يخلص",
      body: `${plan ? `اشتراك باقة ${plan}` : "اشتراكك"} ${when}. جدّده عشان الخدمة ماتقفش.`,
      url: "/subscription",
      tag: "subscription_expiring",
      action: "جدّد الاشتراك",
    };
  },

  lab_suspended() {
    return {
      title: "المعمل اتوقّف",
      body: "حساب المعمل اتوقّف مؤقتًا. تواصل مع الدعم عشان نرجّعه.",
      url: "/support",
      tag: "lab_suspended",
      action: "تواصل مع الدعم",
    };
  },
};

/**
 * بيبني محتوى الإشعار. بيرجّع null لو النوع للمالك بس والمستلم فني.
 * للفني (وللطلبات القادمة من الصفحة العامة للجميع): مفيش أسعار ولا أرقام تليفون في أي حقل.
 */
export function buildNotification(kind: NotifyKind, params: NotifyParams, audience: NotifyAudience): NotificationContent | null {
  if (audience === "technician" && !isStaffKind(kind)) return null;
  const builder = BUILDERS[kind];
  if (!builder) return null;

  const draft = builder(params, audience);
  const strip = audience === "technician" || kind === "doctor_order";
  const finalize = (value: string, max: number) => clip(strip ? scrubSensitive(value) : value, max);

  return {
    title: finalize(draft.title, MAX_TITLE) || "إشعار من المعمل",
    body: finalize(draft.body, MAX_BODY),
    url: safeInternalUrl(draft.url),
    tag: clip(draft.tag, MAX_TAG),
    action: clip(draft.action, 24),
  };
}

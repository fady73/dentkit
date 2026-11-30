// عرض إشعارات التطبيق (الجرس وصفحة /notifications): دوال صافية من غير داتابيز ولا React، عشان تتختبر.
import { ALL_KINDS, STAFF_KINDS, isNotifyKind, type NotifyKind } from "@/lib/notify-templates";

export type NotificationTone = "teal" | "blue" | "amber" | "red";

export type KindMeta = {
  label: string;
  /** شرح قصير يظهر في إعدادات الإشعارات */
  description: string;
  icon: string;
  tone: NotificationTone;
};

export const KIND_META: Record<NotifyKind, KindMeta> = {
  doctor_order: {
    label: "طلب من صفحة المعمل",
    description: "لما دكتور يبعت طلب من صفحة المعمل العامة.",
    icon: "inbox",
    tone: "teal",
  },
  new_order: {
    label: "طلب جديد من دكتور",
    description: "لما دكتور يعمل طلب من لينكه الخاص.",
    icon: "file-plus",
    tone: "teal",
  },
  order_unconfirmed: {
    label: "طلب مستني التأكيد",
    description: "طلب دكتور بقاله فترة من غير ما المعمل يأكده.",
    icon: "clock",
    tone: "amber",
  },
  tech_status: {
    label: "تحديث من الفني",
    description: "لما فني يغيّر حالة طلب.",
    icon: "wrench",
    tone: "blue",
  },
  payment_transfer: {
    label: "تحويل من دكتور",
    description: "لما دكتور يبعت إيصال تحويل ويستنى تأكيدك.",
    icon: "banknote",
    tone: "amber",
  },
  dues_overdue: {
    label: "مستحقات متأخرة",
    description: "دكتور اتأخر في الدفع عن المدة اللي حددتها.",
    icon: "alert",
    tone: "red",
  },
  due_digest: {
    label: "مواعيد التسليم",
    description: "ملخص يومي بالطلبات اللي ميعاد تسليمها قرّب أو فات.",
    icon: "calendar",
    tone: "blue",
  },
  password_changed: {
    label: "تغيير كلمة المرور",
    description: "تنبيه أمان لما كلمة مرورك تتغيّر.",
    icon: "shield",
    tone: "red",
  },
  plan_limit: {
    label: "حد الباقة",
    description: "لما استخدامك يقرّب من حد الباقة أو يوصله.",
    icon: "gauge",
    tone: "amber",
  },
  subscription_expiring: {
    label: "انتهاء الاشتراك",
    description: "تذكير قبل ما اشتراكك يخلص.",
    icon: "card",
    tone: "amber",
  },
  lab_suspended: {
    label: "إيقاف المعمل",
    description: "لو حساب المعمل اتوقّف.",
    icon: "ban",
    tone: "red",
  },
  order_assigned: {
    label: "طلب اتسندلك",
    description: "لما المعمل يسند لك طلب.",
    icon: "user-check",
    tone: "teal",
  },
};

/** ترتيب العرض في الإعدادات */
const DISPLAY_ORDER: readonly NotifyKind[] = [
  "doctor_order",
  "new_order",
  "order_assigned",
  "order_unconfirmed",
  "tech_status",
  "payment_transfer",
  "dues_overdue",
  "due_digest",
  "password_changed",
  "plan_limit",
  "subscription_expiring",
  "lab_suspended",
];

export function metaFor(kind: string): KindMeta {
  return isNotifyKind(kind)
    ? KIND_META[kind]
    : { label: "إشعار", description: "", icon: "bell", tone: "teal" };
}

/** الأنواع اللي المستخدم ممكن يستلمها: المالك كلها، والفني أنواع الطاقم بس */
export function kindsForRole(role: string | null | undefined): NotifyKind[] {
  const allowed: readonly string[] = role === "owner" ? ALL_KINDS : STAFF_KINDS;
  return DISPLAY_ORDER.filter((kind) => allowed.includes(kind));
}

// ===== التفضيلات =====

export type PrefRow = { kind: string; push: boolean; in_app: boolean };

/** أنواع اتقفل عرضها في التطبيق (in_app = false). الإشعار بيتسجّل لكنه مبيظهرش في الجرس. */
export function hiddenKinds(prefs: readonly PrefRow[]): string[] {
  return prefs.filter((pref) => pref.in_app === false).map((pref) => pref.kind);
}

export function isVisible(kind: string, hidden: readonly string[]): boolean {
  return !hidden.includes(kind);
}

export type PrefChoice = { kind: NotifyKind; push: boolean; in_app: boolean };

/** صفوف التفضيلات من الفورم: خانة مش متعلّمة = مقفولة. الأنواع غير المسموحة للدور بتتتجاهل. */
export function parsePrefsForm(get: (name: string) => string | null, role: string | null | undefined): PrefChoice[] {
  const checked = (name: string) => {
    const value = get(name);
    return value === "on" || value === "1" || value === "true";
  };
  return kindsForRole(role).map((kind) => ({
    kind,
    push: checked(`push:${kind}`),
    in_app: checked(`app:${kind}`),
  }));
}

/** القيمة الحالية لنوع (الافتراضي: الاتنين مفتوحين) */
export function prefFor(prefs: readonly PrefRow[], kind: string): { push: boolean; in_app: boolean } {
  const row = prefs.find((pref) => pref.kind === kind);
  return { push: row ? row.push : true, in_app: row ? row.in_app : true };
}

// ===== التنبيه اليومي بمواعيد التسليم (إعدادات المعمل) =====

export const DUE_ALERT_DAYS = [0, 1, 2, 3] as const;
export const DUE_ALERT_DAY_LABELS: Record<number, string> = {
  0: "النهارده",
  1: "بكرة",
  2: "بعد بكرة",
  3: "بعد 3 أيام",
};
export const DUE_ALERT_MIN_HOUR = 5;
export const DUE_ALERT_MAX_HOUR = 22;

export type DueAlertSettings = { due_alert_enabled: boolean; due_alert_hour: number; due_alert_days: number[] };

export function parseDueAlertForm(
  get: (name: string) => string | null,
  getAll: (name: string) => string[],
): { ok: true; value: DueAlertSettings } | { ok: false; error: string } {
  const enabled = get("due_alert_enabled") === "on";
  const hour = Number(get("due_alert_hour"));
  if (!Number.isInteger(hour) || hour < DUE_ALERT_MIN_HOUR || hour > DUE_ALERT_MAX_HOUR) {
    return { ok: false, error: `الساعة لازم تكون من ${DUE_ALERT_MIN_HOUR} الصبح لـ ${DUE_ALERT_MAX_HOUR - 12} بالليل.` };
  }
  const days = Array.from(new Set(getAll("due_alert_days").map(Number))).filter((d) =>
    (DUE_ALERT_DAYS as readonly number[]).includes(d),
  );
  days.sort((a, b) => a - b);
  if (enabled && days.length === 0) return { ok: false, error: "اختار يوم واحد على الأقل للتنبيه." };
  return { ok: true, value: { due_alert_enabled: enabled, due_alert_hour: hour, due_alert_days: days.length ? days : [0, 1] } };
}

/** "9 الصبح" / "12 الضهر" / "3 العصر" / "8 بالليل" */
export function hourLabel(hour: number): string {
  if (hour === 0) return "12 بالليل";
  if (hour < 12) return `${hour} الصبح`;
  if (hour === 12) return "12 الضهر";
  const h = hour - 12;
  return `${h} ${hour < 17 ? "العصر" : "بالليل"}`;
}

// ===== الوقت =====

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "دلوقتي" / "من 5 دقايق" / "من ساعتين" / "امبارح" / "من 3 أيام" / تاريخ */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const at = new Date(iso).getTime();
  if (!Number.isFinite(at)) return "";
  const diff = Math.max(0, now - at);
  if (diff < MINUTE) return "دلوقتي";
  if (diff < HOUR) {
    const m = Math.floor(diff / MINUTE);
    return m === 1 ? "من دقيقة" : m === 2 ? "من دقيقتين" : m <= 10 ? `من ${m} دقايق` : `من ${m} دقيقة`;
  }
  if (diff < DAY) {
    const h = Math.floor(diff / HOUR);
    return h === 1 ? "من ساعة" : h === 2 ? "من ساعتين" : h <= 10 ? `من ${h} ساعات` : `من ${h} ساعة`;
  }
  const d = Math.floor(diff / DAY);
  if (d === 1) return "امبارح";
  if (d <= 6) return d === 2 ? "من يومين" : `من ${d} أيام`;
  return new Date(at).toLocaleDateString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long" });
}

function cairoDay(ms: number): string {
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
}

export type NotificationItem = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  url: string | null;
  read_at: string | null;
  created_at: string;
};

/** تقسيم القايمة لمجموعات: النهارده / امبارح / تاريخ (بتوقيت القاهرة). الترتيب محفوظ. */
export function groupByDay(items: readonly NotificationItem[], now: number = Date.now()): { label: string; items: NotificationItem[] }[] {
  const today = cairoDay(now);
  const yesterday = cairoDay(now - DAY);
  const groups: { key: string; label: string; items: NotificationItem[] }[] = [];
  for (const item of items) {
    const key = cairoDay(new Date(item.created_at).getTime());
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      const label =
        key === today
          ? "النهارده"
          : key === yesterday
            ? "امبارح"
            : new Date(item.created_at).toLocaleDateString("ar-EG", {
                timeZone: "Africa/Cairo",
                weekday: "long",
                day: "numeric",
                month: "long",
              });
      group = { key, label, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups.map(({ label, items: list }) => ({ label, items: list }));
}

export const PAGE_SIZE = 30;
export const BELL_LIMIT = 8;

/** رابط داخلي بس (الإشعارات القديمة ممكن يبقى فيها null أو رابط غريب) */
export function targetUrl(url: string | null | undefined): string {
  if (typeof url !== "string") return "/notifications";
  if (!/^\/[^/\\]/.test(url) || /[\s\\]/.test(url)) return "/notifications";
  return url;
}

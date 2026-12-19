// تخطيط الإشعارات المجدولة (تذكيرات): دوال نقية بدون قاعدة بيانات عشان تتختبر بسهولة.
// التنفيذ الفعلي (قراءة البيانات واستدعاء notifyLab) في notify-cron.ts.
import { getPlan, normalizePlanKey } from "@/lib/plans";
import type { NotifyInput } from "@/lib/notify-core";

const DAY_MS = 86_400_000;

/** ساعة القاهرة (0–23) للحظة معيّنة */
export function cairoHour(now: Date): number {
  const text = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", hourCycle: "h23" }).format(now);
  const hour = Number(text);
  return Number.isFinite(hour) ? hour % 24 : 0;
}

/** فرق الأيام بين تاريخين yyyy-mm-dd (a - b) */
export function dayDiff(a: string, b: string): number {
  const x = Date.parse(`${a.slice(0, 10)}T00:00:00Z`);
  const y = Date.parse(`${b.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return Number.NaN;
  return Math.round((x - y) / DAY_MS);
}

// ===== انتهاء الاشتراك =====

export const EXPIRY_THRESHOLDS = [0, 1, 3, 7] as const;

/** أقرب عتبة (0/1/3/7) ≥ الأيام المتبقية. null لو بعيد (أكتر من 7) أو الاشتراك خلص من قبل كده. */
export function expiryThreshold(daysLeft: number): number | null {
  if (!Number.isFinite(daysLeft) || daysLeft < 0 || daysLeft > 7) return null;
  return EXPIRY_THRESHOLDS.find((t) => t >= daysLeft) ?? null;
}

export type LabInfo = {
  id: string;
  plan?: string | null;
  plan_expires_at?: string | null;
  suspended_at?: string | null;
  trial_ends_at?: string | null;
};

/** تنبيه المالك قبل نهاية الاشتراك أو التجربة (14 يوم). مرة لكل عتبة. */
export function planSubscriptionExpiring(labs: readonly LabInfo[], today: string): NotifyInput[] {
  const out: NotifyInput[] = [];
  for (const lab of labs) {
    if (lab.suspended_at || !lab.plan_expires_at) continue;
    const key = normalizePlanKey(lab.plan);
    if (!key || key === "trial") continue;
    const expiresAt = lab.plan_expires_at.slice(0, 10);
    const daysLeft = dayDiff(expiresAt, today);
    const threshold = expiryThreshold(daysLeft);
    if (threshold === null) continue;
    out.push({
      labId: lab.id,
      kind: "subscription_expiring",
      params: {
        daysLeft,
        planName: getPlan(key).name,
        ...(lab.trial_ends_at && lab.trial_ends_at.slice(0, 10) === expiresAt ? { trial: 1 } : {}),
      },
      dedupeKey: `subscription_expiring:${lab.id}:${expiresAt}:${threshold}`,
    });
  }
  return out;
}

// ===== طلبات مستنية تأكيد =====

/** أول تذكير بعد 3 ساعات، والتاني بعد 24 ساعة */
export const UNCONFIRMED_STAGES = [3, 24] as const;
export const UNCONFIRMED_MAX_AGE_HOURS = 7 * 24;
export const UNCONFIRMED_CAP_PER_LAB = 20;
export const QUIET_START_HOUR = 22;
export const QUIET_END_HOUR = 8;

/** ساعات الهدوء: مفيش تذكيرات بالليل */
export function isQuietHour(hour: number): boolean {
  return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
}

/** أعلى مرحلة تذكير وصلها الطلب. null = لسه بدري أو قديم أوي. */
export function unconfirmedStage(hours: number): number | null {
  if (!Number.isFinite(hours) || hours < UNCONFIRMED_STAGES[0] || hours > UNCONFIRMED_MAX_AGE_HOURS) return null;
  let stage: number | null = null;
  for (const s of UNCONFIRMED_STAGES) if (hours >= s) stage = s;
  return stage;
}

export type OpenOrder = {
  id: string;
  lab_id: string;
  doctor_id?: string | null;
  patient_name?: string | null;
  due_date?: string | null;
  status?: string | null;
  source?: string | null;
  confirmed_at?: string | null;
  created_at?: string | null;
  cancelled_at?: string | null;
  assigned_to?: string | null;
};

export function planUnconfirmed(input: {
  orders: readonly OpenOrder[];
  doctorNames: ReadonlyMap<string, string>;
  now: Date;
}): NotifyInput[] {
  if (isQuietHour(cairoHour(input.now))) return [];
  const perLab = new Map<string, number>();
  const candidates = input.orders
    .filter((o) => o.source === "doctor" && !o.confirmed_at && !o.cancelled_at && o.status !== "delivered" && o.created_at)
    .map((o) => ({ order: o, hours: (input.now.getTime() - Date.parse(o.created_at as string)) / 3_600_000 }))
    .sort((a, b) => b.hours - a.hours);

  const out: NotifyInput[] = [];
  for (const { order, hours } of candidates) {
    const stage = unconfirmedStage(hours);
    if (stage === null) continue;
    const used = perLab.get(order.lab_id) ?? 0;
    if (used >= UNCONFIRMED_CAP_PER_LAB) continue;
    perLab.set(order.lab_id, used + 1);
    out.push({
      labId: order.lab_id,
      kind: "order_unconfirmed",
      refId: order.id,
      params: {
        orderId: order.id,
        doctorName: order.doctor_id ? input.doctorNames.get(order.doctor_id) : undefined,
        patientName: order.patient_name,
        hours: Math.floor(hours),
      },
      dedupeKey: `order_unconfirmed:${order.id}:${stage}`,
    });
  }
  return out;
}

// ===== ملخص مواعيد التسليم =====

export type DueSettingsRow = {
  lab_id: string;
  due_alert_enabled?: boolean | null;
  due_alert_hour?: number | null;
  due_alert_days?: number[] | null;
  overdue_months?: number | null;
  min_balance?: number | string | null;
};

export type DueSettings = { enabled: boolean; hour: number; days: number[] };

export const DEFAULT_DUE_SETTINGS: DueSettings = { enabled: true, hour: 9, days: [0, 1] };

export function dueSettingsOf(row: DueSettingsRow | undefined | null): DueSettings {
  if (!row) return DEFAULT_DUE_SETTINGS;
  const hour = Number(row.due_alert_hour);
  const days = Array.isArray(row.due_alert_days)
    ? [...new Set(row.due_alert_days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 3))].sort()
    : DEFAULT_DUE_SETTINGS.days;
  return {
    enabled: row.due_alert_enabled !== false,
    hour: Number.isInteger(hour) && hour >= 5 && hour <= 22 ? hour : DEFAULT_DUE_SETTINGS.hour,
    days,
  };
}

/** الملخص بيتبعت أول ما ساعة القاهرة توصل لساعة المعمل (والتكرار بيتمنع بالـ dedupe اليومي) */
export function digestIsDue(settings: DueSettings, hour: number): boolean {
  return settings.enabled && hour >= settings.hour;
}

export type DigestCounts = { today: number; tomorrow: number; later: number; laterDays: number; late: number };

export type DigestViewer = { id: string; role: "owner" | "technician" };

/**
 * عدادات الملخص. المتأخر بيتحسب دايمًا. الفني بيشوف اللي متسند له أو غير المتسند لحد.
 * الطلبات اللي لسه مستنية تأكيد المعمل مش داخلة (ليها تذكير لوحده).
 */
export function digestCounts(orders: readonly OpenOrder[], today: string, days: readonly number[], viewer: DigestViewer): DigestCounts {
  const want = new Set(days);
  // لو اتحدد يوم 2 أو 3: الطلبات اللي بعد بكرة لحد آخر يوم محدد كلها بتتعد في "later"
  const laterSelected = days.some((d) => d >= 2);
  const laterDays = Math.max(2, ...days.filter((d) => d >= 2));
  const counts: DigestCounts = { today: 0, tomorrow: 0, later: 0, laterDays, late: 0 };
  for (const order of orders) {
    if (order.cancelled_at || order.status === "delivered" || !order.due_date || !order.confirmed_at) continue;
    if (viewer.role === "technician" && order.assigned_to && order.assigned_to !== viewer.id) continue;
    const offset = dayDiff(order.due_date, today);
    if (!Number.isFinite(offset)) continue;
    if (offset < 0) counts.late += 1;
    else if (offset === 0 && want.has(0)) counts.today += 1;
    else if (offset === 1 && want.has(1)) counts.tomorrow += 1;
    else if (offset >= 2 && offset <= laterDays && laterSelected) counts.later += 1;
  }
  return counts;
}

export type StaffProfile = { id: string; lab_id: string; role: string };

/** ملخص يومي لكل مستخدم في المعمل (مالك وفنيين). مفيش إشعار لو كل العدادات صفر. */
export function planDigest(input: {
  labId: string;
  orders: readonly OpenOrder[];
  staff: readonly StaffProfile[];
  settings: DueSettings;
  today: string;
  /** مستخدمين اتبعتلهم ملخص النهارده فعلًا (توفير شغل بس، الـ dedupe هو الضمان) */
  alreadySent?: ReadonlySet<string>;
}): NotifyInput[] {
  const out: NotifyInput[] = [];
  for (const person of input.staff) {
    if (person.role !== "owner" && person.role !== "technician") continue;
    if (input.alreadySent?.has(person.id)) continue;
    const counts = digestCounts(input.orders, input.today, input.settings.days, { id: person.id, role: person.role });
    if (counts.today + counts.tomorrow + counts.later + counts.late === 0) continue;
    out.push({
      labId: input.labId,
      kind: "due_digest",
      recipients: [person.id],
      params: counts,
      dedupeKey: `due_digest:${input.today}`,
    });
  }
  return out;
}

// ===== مستحقات متأخرة (للمالك) =====

export const DUES_CAP_PER_LAB = 10;

export type OverdueCandidate = { doctorId: string; doctorName: string; balance: number; monthsOverdue: number };

/** دكاترة متأخرين: على الأقل overdueMonths شهر ورصيد >= minBalance. أكبر مبلغ الأول، والتنبيه مرة في الشهر لكل دكتور. */
export function planDues(input: {
  labId: string;
  candidates: readonly OverdueCandidate[];
  overdueMonths: number;
  minBalance: number;
  /** yyyy-mm-dd (النهارده) */
  today: string;
}): NotifyInput[] {
  const month = input.today.slice(0, 7);
  return input.candidates
    .filter((c) => c.balance > 0 && c.balance >= input.minBalance && c.monthsOverdue >= Math.max(1, input.overdueMonths))
    .sort((a, b) => b.balance - a.balance)
    .slice(0, DUES_CAP_PER_LAB)
    .map((c) => ({
      labId: input.labId,
      kind: "dues_overdue" as const,
      refId: c.doctorId,
      params: { doctorId: c.doctorId, doctorName: c.doctorName, amount: Math.round(c.balance), months: c.monthsOverdue },
      dedupeKey: `dues_overdue:${c.doctorId}:${month}`,
    }));
}

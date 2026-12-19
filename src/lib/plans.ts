// باقات الاشتراك: config واحد للأسماء والحدود والمميزات. مفيش أسعار هنا ولا في أي مكان في التطبيق.
// كل باقة بتشمل اللي قبلها. تغيير الباقة والتجديد بيتم من لوحة /admin بتاعة المنصة (الدفع برّه التطبيق).
// الحدود هنا لازم تفضل زي supabase/migrations/034_plans_restructure.sql (فيه اختبار بيتأكد من ده).

export type PlanKey = "trial" | "basic" | "pro" | "enterprise";

export const PLAN_KEYS: readonly PlanKey[] = ["trial", "basic", "pro", "enterprise"];

export type LimitKey = "orders_per_month" | "users";

/** null = من غير حد */
export type PlanLimit = number | null;

/** ميزات متاحة وبتتفرض (على السيرفر، مش في الواجهة بس) */
export const ACTIVE_FEATURES = [
  "doctor_order_details",
  "doctor_intake",
  "lab_public_page",
  "payment_collection",
  "payment_reminders",
  "doctor_push",
  "lab_notifications",
  "realtime_orders",
  "daily_summary",
  "overdue_reminders",
  "technician_roles",
  "expenses",
  "recurring_expenses",
  "net_profit",
  "profit_per_item",
  "profit_per_doctor",
] as const;

/** ميزات "قريبًا": الأعلام موجودة بس ومتربطتش بأي منطق، وبتظهر في صفحة الاشتراك بعلامة "قريبًا" */
export const COMING_SOON_FEATURES = [
  "custom_logo",
  "work_assignment",
  "remakes_tracking",
  "inventory",
  "qr_tickets",
  "courier_tracking",
  "monthly_reports",
] as const;

export type ActiveFeature = (typeof ACTIVE_FEATURES)[number];
export type ComingSoonFeature = (typeof COMING_SOON_FEATURES)[number];
export type FeatureKey = ActiveFeature | ComingSoonFeature;

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  doctor_order_details: "خط حالة الطلب والصور في لينك الدكتور",
  doctor_intake: "الدكتور يبعت طلب من لينكه",
  lab_public_page: "صفحة المعمل العامة (الطلب بينزل أوردر مباشرة في صفحة الطلبات)",
  payment_collection: "تحصيل الدفع (إنستاباي / فودافون كاش / تحويل بنكي / رفع الإيصال)",
  payment_reminders: "تذكيرات الدفع",
  doctor_push: "إشعارات الموبايل للدكتور",
  lab_notifications: "إشعارات المعمل",
  realtime_orders: "الطلبات الجديدة لحظيًا",
  daily_summary: "الملخص اليومي",
  overdue_reminders: "تنبيهات الطلبات المتأخرة",
  technician_roles: "إضافة فنيين",
  expenses: "المصروفات",
  recurring_expenses: "المصروفات المتكررة",
  net_profit: "صافي الربح",
  profit_per_item: "ربح كل تركيبة",
  profit_per_doctor: "ربح كل دكتور",
  custom_logo: "شعار المعمل على الفواتير",
  work_assignment: "توزيع الشغل على الفنيين",
  remakes_tracking: "متابعة الإعادات",
  inventory: "المخزون",
  qr_tickets: "تذاكر QR للطلبات",
  courier_tracking: "متابعة المندوب",
  monthly_reports: "التقارير الشهرية",
};

export type Plan = {
  key: PlanKey;
  name: string;
  tagline: string;
  limits: Record<LimitKey, PlanLimit>;
  /** الميزات اللي الباقة دي بتضيفها فوق اللي قبلها */
  features: readonly FeatureKey[];
  /** مميزات أساسية بتتعرض في الكارت (مش بتتقفل بأي باقة) */
  core?: readonly string[];
  /** زرار الكارت: الباقات العادية بتطلب الترقية، ومؤسسات بتتواصل */
  contact?: boolean;
};

export const PLANS: readonly Plan[] = [
  {
    key: "trial",
    name: "مجانية",
    tagline: "لتجربة إدارة الطلبات الأساسية فقط",
    limits: { orders_per_month: 5, users: 1 },
    features: [],
    core: [
      "إضافة وإدارة الطلبات",
      "إدارة الدكاترة وأنواع الشغل",
    ],
  },
  {
    key: "basic",
    name: "أساسي",
    tagline: "لمعمل صغير شغّال كل يوم",
    limits: { orders_per_month: 40, users: 2 },
    // صفحة المعمل العامة: نفس باقة استقبال الطلبات زي ما كانت. لازم تطابق plan_allows_lab_page في migration 044
    features: [
      "payment_collection",
      "payment_reminders",
      "doctor_intake",
      "lab_public_page",
      "doctor_order_details",
      "doctor_push",
      "lab_notifications",
      "realtime_orders",
      "daily_summary",
      "overdue_reminders",
    ],
  },
  {
    key: "pro",
    name: "احترافي",
    tagline: "لمعمل بفريق وحسابات",
    limits: { orders_per_month: null, users: 5 },
    // الباقة الوحيدة اللي بتتباع (DentKit): فيها كل الميزات الشغّالة، فمفيش حاجة تتقفل وتطلب ترقية
    features: ["technician_roles", "expenses", "recurring_expenses", "net_profit", "profit_per_item", "profit_per_doctor"],
  },
  {
    key: "enterprise",
    name: "مؤسسات",
    tagline: "لمعمل كبير بأكتر من فريق",
    limits: { orders_per_month: null, users: null },
    features: [...COMING_SOON_FEATURES],
    contact: true,
  },
];

// مفتوحة لكل الباقات ومتتقفلش، عشان محدش يخسر حاجة بيستخدمها
export const OPEN_TO_ALL: readonly string[] = [
  "بلّغ الدكتور على واتساب",
  "تصدير CSV",
];

const PLAN_BY_KEY: Record<PlanKey, Plan> = Object.fromEntries(PLANS.map((plan) => [plan.key, plan])) as Record<
  PlanKey,
  Plan
>;

export function isPlanKey(value: unknown): value is PlanKey {
  return typeof value === "string" && (PLAN_KEYS as readonly string[]).includes(value);
}

// بعد migration 034 المفاتيح القديمة (starter/small/lab) مبتظهرش. لحد ما تتنفذ، الكود بيفهمها
// عشان المعمل ما يتفتحش له كل حاجة بالغلط. pro القديمة نفس مفتاح pro الجديدة، فملهاش تحويل.
const LEGACY_KEYS: Record<string, PlanKey> = { starter: "trial", small: "basic", lab: "pro" };

export function normalizePlanKey(value: unknown): PlanKey | null {
  if (isPlanKey(value)) return value;
  return typeof value === "string" ? (LEGACY_KEYS[value] ?? null) : null;
}

export function getPlan(key: PlanKey): Plan {
  return PLAN_BY_KEY[key];
}

export function planName(key: PlanKey): string {
  return PLAN_BY_KEY[key].name;
}

/** أي حاجة فيها باقة المعمل الفعلية (LabAccess أو {plan}) أو مفتاح الباقة نفسه */
export type PlanSubject = PlanKey | { plan: PlanKey };

function keyOf(subject: PlanSubject): PlanKey {
  return typeof subject === "string" ? subject : subject.plan;
}

/** كل ميزات الباقة بما فيها اللي قبلها */
export function featuresOf(subject: PlanSubject): Set<FeatureKey> {
  const index = PLAN_KEYS.indexOf(keyOf(subject));
  const all = new Set<FeatureKey>();
  for (const plan of PLANS.slice(0, index + 1)) for (const feature of plan.features) all.add(feature);
  return all;
}

/**
 * حساب شغّال (في التجربة أو مشترك، مش مقفول): كل الميزات الشغّالة مفتوحة مهما كانت الباقة المتسجلة.
 * باقة واحدة: مفيش ميزة تتقفل على حد شغّال، والقفل الوحيد هو قفل الحساب كله لما التجربة أو الاشتراك يخلص.
 */
function isActiveAccess(subject: PlanSubject): boolean {
  // "trial" هنا هي الباقة المجانية القديمة (قبل migration 056). بعد 056 التجربة نفسها باقة pro لمدة 14 يوم
  if (typeof subject !== "object" || subject.plan === "trial") return false;
  return "locked" in subject && subject.locked === false && "expired" in subject && subject.expired === false;
}

/** الباقة الوحيدة اللي بتتباع: حدودها هي حدود أي حساب شغّال */
const SOLD_PLAN: PlanKey = "pro";

export function hasFeature(subject: PlanSubject, feature: FeatureKey): boolean {
  if (isActiveAccess(subject) && (ACTIVE_FEATURES as readonly string[]).includes(feature)) return true;
  return featuresOf(subject).has(feature);
}

/** حد الباقة. null يعني من غير حد */
export function getLimit(subject: PlanSubject, limit: LimitKey): PlanLimit {
  const key = keyOf(subject);
  if (isActiveAccess(subject) && PLAN_KEYS.indexOf(key) < PLAN_KEYS.indexOf(SOLD_PLAN)) return PLAN_BY_KEY[SOLD_PLAN].limits[limit];
  return PLAN_BY_KEY[key].limits[limit];
}

/** أقل باقة بتفتح الميزة دي (لزرار "متاحة في باقة ...") */
export function minPlanFor(feature: FeatureKey): PlanKey {
  return PLANS.find((plan) => plan.features.includes(feature))?.key ?? "enterprise";
}

/** أقل باقة حدّها أعلى من الباقة الحالية (للترقية لما الحد يخلص). null لو مفيش أعلى */
export function nextPlanWithMoreOf(subject: PlanSubject, limit: LimitKey): PlanKey | null {
  const current = getLimit(subject, limit);
  if (current === null) return null;
  const index = PLAN_KEYS.indexOf(keyOf(subject));
  for (const plan of PLANS.slice(index + 1)) {
    const next = plan.limits[limit];
    if (next === null || next > current) return plan.key;
  }
  return null;
}

/** ملخص مميزات الباقة للكارت: الحدود + اللي بتضيفه الباقة */
export function planHighlights(plan: Plan): { text: string; soon: boolean }[] {
  const orders = plan.limits.orders_per_month;
  const users = plan.limits.users;
  const items: { text: string; soon: boolean }[] = [
    { text: orders === null ? "طلبات من غير حد" : `${orders} طلب كل 30 يوم`, soon: false },
    {
      text: users === null ? "مستخدمين من غير حد" : users === 1 ? "المالك بس" : `المالك + ${users - 1} ${users - 1 === 1 ? "فني" : "فنيين"}`,
      soon: false,
    },
    ...(plan.core ?? []).map((text) => ({ text, soon: false })),
    ...plan.features
      .filter((feature) => feature !== "technician_roles")
      .map((feature) => ({
        text: FEATURE_LABELS[feature],
        soon: (COMING_SOON_FEATURES as readonly string[]).includes(feature),
      })),
  ];
  return items;
}

/** تنبيه عند 80% من حد الطلبات، والحد نفسه بيقفل الإضافة بس لما يخلص فعلًا */
export const ORDERS_WARN_RATIO = 0.8;

export type OrdersLimitState = "unlimited" | "ok" | "warn" | "full";

export function ordersLimitState(used: number, limit: PlanLimit): OrdersLimitState {
  if (limit === null) return "unlimited";
  if (used >= limit) return "full";
  if (used >= limit * ORDERS_WARN_RATIO) return "warn";
  return "ok";
}

/** أيام التجربة لكل معمل جديد. لازم تطابق supabase/migrations/056_trial_14_days.sql */
export const TRIAL_DAYS = 14;

export type EffectivePlan = {
  plan: PlanKey;
  /** الباقة المدفوعة انتهت واترجّعنا لباقة التجربة */
  expired: boolean;
  expiresAt: string | null;
  /** الأيام المتبقية (للباقات المدفوعة اللي ليها تاريخ انتهاء) */
  daysLeft: number | null;
  /** المعمل لسه في فترة التجربة (14 يوم) ومدفعش */
  onTrial: boolean;
  /** التجربة أو الاشتراك خلص: الحساب مقفول لحد ما يشترك */
  locked: boolean;
};

/**
 * الباقة الفعلية النهارده: الباقة المدفوعة لو انتهت بترجع "تجربة".
 * trialEndsAt: undefined = عمود trial_ends_at مش موجود (migration 056 لسه ما اتنفذتش)، فالمجانية القديمة بتفضل شغالة.
 * بعد 056 مفيش مجانية: أي معمل من غير اشتراك شغّال بيتقفل.
 */
export function effectivePlan(
  plan: PlanKey,
  expiresAt: string | null,
  today: string,
  trialEndsAt?: string | null,
): EffectivePlan {
  const subscriptionsOnly = trialEndsAt !== undefined;
  if (plan === "trial") {
    return { plan, expired: subscriptionsOnly, expiresAt: null, daysLeft: null, onTrial: false, locked: subscriptionsOnly };
  }
  if (expiresAt && expiresAt < today) {
    return { plan: "trial", expired: true, expiresAt, daysLeft: null, onTrial: false, locked: subscriptionsOnly };
  }
  const daysLeft = expiresAt ? Math.round((Date.parse(expiresAt) - Date.parse(today)) / 86_400_000) : null;
  // لو الاشتراك لسه بينتهي يوم نهاية التجربة يبقى مدفعش (الدفع أو التمديد بيغيّر تاريخ الانتهاء)
  const onTrial = Boolean(trialEndsAt) && expiresAt === trialEndsAt;
  return { plan, expired: false, expiresAt, daysLeft, onTrial, locked: false };
}

// تمديد الاشتراك شهر: من تاريخ الانتهاء لو لسه شغال، وإلا من النهارده
export function extendOneMonth(expiresAt: string | null, today: string): string {
  const from = expiresAt && expiresAt >= today ? expiresAt : today;
  const [y, m, d] = from.split("-").map(Number);
  const target = new Date(Date.UTC(y, m, 1)); // أول الشهر اللي بعده
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

// الفترة الحالية للحدود: 30 يوم بتبدأ من تاريخ تسجيل المعمل وبتتكرر.
export const CYCLE_DAYS = 30;

export function billingCycle(anchorIso: string, today: string): { start: string; end: string; daysLeft: number } {
  const day = 86_400_000;
  const elapsed = Math.max(0, Math.round((Date.parse(today) - Date.parse(anchorIso)) / day));
  const index = Math.floor(elapsed / CYCLE_DAYS);
  const start = new Date(Date.parse(anchorIso) + index * CYCLE_DAYS * day).toISOString().slice(0, 10);
  const end = new Date(Date.parse(start) + CYCLE_DAYS * day).toISOString().slice(0, 10);
  const daysLeft = Math.round((Date.parse(end) - Date.parse(today)) / day);
  return { start, end, daysLeft };
}

/**
 * الباقة اللي العميل يقدر يشتريها فعلًا عشان يوصل للباقة دي. من migration 052 الداتابيز فيها trial و pro بس،
 * فـ"أساسي" بقت جزء من "احترافي". مؤسسات بتفضل زي ما هي (تواصل). استخدمها في أي زرار أو نص ترقية.
 */
export function purchasablePlan(target: PlanKey): PlanKey {
  return target === "basic" ? "pro" : target;
}

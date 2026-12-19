import { CalendarCheck, CalendarClock, Check, CreditCard, Crown, Hourglass, Lock, RefreshCw } from "lucide-react";
import clsx from "clsx";
import { Banner, Card, Pill, buttonClass } from "@/components/ui";
import { ConfirmDelete } from "@/components/confirm-delete";
import { AutoCheckout } from "@/components/auto-checkout";
import { requireOwner } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { accessFrom } from "@/lib/plan-access";
import { ACTIVE_FEATURES, FEATURE_LABELS, OPEN_TO_ALL, TRIAL_DAYS, getLimit, hasFeature } from "@/lib/plans";
import { cairoToday, formatDateAr } from "@/lib/domain/dates";
import { NOUNS, formatCount } from "@/lib/domain/arabic";
import { cancelRenewal, resumeRenewal } from "./actions";

export const metadata = { title: "الاشتراك | DentKit" };

type LabPlanRow = {
  plan?: string;
  plan_expires_at?: string | null;
  plan_started_at?: string | null;
  plan_cancel_requested_at?: string | null;
  trial_ends_at?: string | null;
};

// باقة واحدة: كل المميزات. الحدود والمميزات من plans.ts (الباقة pro)
const PRO_USERS = getLimit("pro", "users");
const PLAN_ITEMS = [
  "طلبات من غير حد",
  PRO_USERS === null ? "مستخدمين من غير حد" : `المالك + ${PRO_USERS - 1} فنيين`,
  "إدارة الطلبات والدكاترة وأنواع الشغل",
  ...ACTIVE_FEATURES.filter((feature) => hasFeature("pro", feature)).map((feature) => FEATURE_LABELS[feature]),
  ...OPEN_TO_ALL,
];

function CheckoutButton({ label, full }: { label: string; full?: boolean }) {
  return (
    <form action="/api/xpay/checkout" method="post">
      <input type="hidden" name="plan" value="pro" />
      <button className={clsx(buttonClass("primary"), full && "w-full")}>
        <CreditCard size={18} />
        {label}
      </button>
    </form>
  );
}

export default async function SubscriptionPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const { checkout } = await searchParams;
  const ctx = await requireOwner({ allowLocked: true });
  const supabase = await createClient();
  const today = cairoToday();

  // الأعمدة الجديدة ممكن تكون لسه مش موجودة (018 / 056)، فبنقرا الأساسي لو فشل
  let { data, error } = await supabase
    .from("labs")
    .select("plan, plan_expires_at, plan_started_at, plan_cancel_requested_at, trial_ends_at")
    .eq("id", ctx.lab.id)
    .maybeSingle();
  if (error) {
    ({ data } = await supabase.from("labs").select("plan, plan_expires_at").eq("id", ctx.lab.id).maybeSingle());
  }
  const row = (data ?? {}) as LabPlanRow;

  const access = accessFrom(row.plan, row.plan_expires_at, today, "trial_ends_at" in row ? row.trial_ends_at : undefined);
  const cancelRequested = Boolean(row.plan_cancel_requested_at);
  const expiresAt = row.plan_expires_at ?? null;
  // التجربة خلصت من غير ما يدفع قبل كده
  const trialEnded = access.locked && (!row.plan_started_at || row.plan === "trial");

  const status = access.locked
    ? { label: "مقفول", tone: "red" as const }
    : access.onTrial
      ? { label: "تجربة مجانية", tone: "blue" as const }
      : cancelRequested
        ? { label: "التجديد ملغي", tone: "amber" as const }
        : { label: "شغّال", tone: "green" as const };

  const remainingText = access.locked
    ? "خلص"
    : access.daysLeft === null
      ? "—"
      : access.daysLeft === 0
        ? "آخر يوم النهارده"
        : formatCount(access.daysLeft, NOUNS.day);

  const stats = [
    {
      icon: CalendarCheck,
      label: access.onTrial ? "بداية التجربة" : "بداية الاشتراك",
      value: access.onTrial
        ? formatDateAr(new Date(Date.parse(row.trial_ends_at ?? today) - TRIAL_DAYS * 86_400_000).toISOString().slice(0, 10))
        : row.plan_started_at
          ? formatDateAr(row.plan_started_at)
          : "—",
    },
    {
      icon: CalendarClock,
      label: access.onTrial ? "نهاية التجربة" : "نهاية الاشتراك",
      value: expiresAt ? formatDateAr(expiresAt) : "من غير تاريخ انتهاء",
    },
    { icon: Hourglass, label: "المتبقي", value: remainingText },
  ];

  const renewalText = access.locked
    ? "الحساب مقفول. اشترك وكل حاجة هترجع تشتغل على طول ببياناتك زي ما هي."
    : access.onTrial
      ? `التجربة ${TRIAL_DAYS} يوم بكل المميزات. لو اشتركت قبل ما تخلص، الشهر بيبدأ بعد نهاية التجربة فمش هتخسر ولا يوم.`
      : cancelRequested
        ? expiresAt
          ? `طلبت إلغاء التجديد. الاشتراك هيكمل لحد ${formatDateAr(expiresAt)} وبعدها الحساب هيتقفل.`
          : "استلمنا طلب الإلغاء وهنوقف الاشتراك ونتواصل معاك."
        : "جدّد قبل ما الاشتراك يخلص، والشهر الجديد بيتضاف بعد تاريخ الانتهاء. مفيش خصم تلقائي.";

  return (
    <div className="flex flex-col gap-6">
      {checkout === "pro" ? <AutoCheckout /> : null}
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-lg bg-h-e9edff text-brand">
          <CreditCard size={24} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">الاشتراك</h1>
          <p className="text-[13px] text-muted">باقة واحدة بكل المميزات، و{TRIAL_DAYS} يوم تجربة مجانية لكل معمل جديد</p>
        </div>
      </div>

      {access.locked ? (
        <Card className="border-h-fda29b">
          <div className="flex flex-col items-start gap-4 px-6 py-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-h-fef3f2 text-danger">
                <Lock size={22} />
              </span>
              <div>
                <h2 className="text-lg font-semibold">
                  {trialEnded ? `فترة التجربة (${TRIAL_DAYS} يوم) خلصت` : "اشتراكك خلص"}
                </h2>
                <p className="mt-1 max-w-xl leading-7 text-muted">
                  الحساب مقفول دلوقتي. بياناتك كلها محفوظة: الدكاترة والطلبات والحسابات. اشترك وكمّل شغلك من مكان ما وقفت.
                </p>
              </div>
            </div>
            <CheckoutButton label="اشترك الآن — 800 جنيه" />
          </div>
        </Card>
      ) : null}

      {!access.locked && !access.onTrial && access.daysLeft !== null && access.daysLeft <= 7 && !cancelRequested ? (
        <Banner tone="warn">
          اشتراكك هيخلص {access.daysLeft === 0 ? "النهارده" : `بعد ${formatCount(access.daysLeft, NOUNS.day)}`}. جدّد قبل كده عشان الحساب ما يتقفلش.
        </Banner>
      ) : null}

      <Card className="overflow-hidden border-transparent">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-h-f1f3ff/70 px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-xl bg-brand text-white">
              <Crown size={24} />
            </span>
            <div>
              <p className="text-[13px] text-muted">باقتك</p>
              <h2 className="text-2xl font-semibold">DentKit</h2>
            </div>
          </div>
          <Pill tone={status.tone}>{status.label}</Pill>
        </div>

        <div className="grid gap-px bg-line sm:grid-cols-3">
          {stats.map((item) => (
            <div key={item.label} className="flex items-center gap-3 bg-h-ffffff px-6 py-5">
              <item.icon size={22} className="shrink-0 text-brand" />
              <div>
                <p className="text-[13px] text-muted">{item.label}</p>
                <p className="mt-0.5 text-lg font-semibold">{item.value}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-4 border-t border-line px-6 py-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <RefreshCw size={18} className="mt-1 shrink-0 text-brand" />
            <p className="max-w-2xl leading-7">{renewalText}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {access.locked ? null : (
              <CheckoutButton label={access.onTrial ? "اشترك الآن — 800 جنيه" : "جدّد الاشتراك — 800 جنيه"} />
            )}
            {!access.locked && !access.onTrial && !cancelRequested ? (
              <ConfirmDelete
                action={cancelRenewal}
                fields={{}}
                triggerLabel="إلغاء التجديد"
                title="إلغاء تجديد الاشتراك؟"
                description={
                  expiresAt
                    ? `اشتراكك هيكمل لحد ${formatDateAr(expiresAt)} بكل مميزاته، وبعدها الحساب هيتقفل لحد ما تشترك تاني. تقدر تتراجع قبل التاريخ ده.`
                    : "هنوقف الاشتراك ونتواصل معاك. تقدر تتراجع قبل ما نكمل."
                }
                confirmLabel="نعم، ألغِ التجديد"
              />
            ) : null}
            {!access.locked && !access.onTrial && cancelRequested ? (
              <form action={resumeRenewal}>
                <button className={buttonClass("secondary")}>تراجع عن الإلغاء</button>
              </form>
            ) : null}
          </div>
        </div>
      </Card>

      <section aria-labelledby="plan-heading" className="overflow-hidden rounded-2xl border border-brand bg-h-ffffff shadow-sm ring-1 ring-brand/20">
        <div className="h-1 bg-brand" />
        <div className="grid gap-6 p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-[12px] font-semibold text-brand">باقة واحدة، كل المميزات</p>
              <h2 id="plan-heading" className="mt-1 text-xl font-bold">
                اشتراك DentKit
              </h2>
            </div>
            <div className="rounded-xl bg-h-eef6f5 px-4 py-4">
              <p className="flex items-baseline gap-1.5">
                <span className="text-3xl font-bold tracking-tight">800</span>
                <span className="font-semibold">جنيه</span>
                <span className="text-[12px] text-muted">/ شهريًا</span>
              </p>
              <p className="mt-1 text-[12px] text-muted">+ رسوم معالجة الدفع تظهر قبل التأكيد</p>
            </div>
            <p className="text-[13px] leading-6 text-muted">
              كل معمل جديد بياخد <strong className="text-ink">{TRIAL_DAYS} يوم تجربة مجانية</strong> بكل المميزات من غير
              بطاقة. بعد التجربة الحساب بيتقفل لحد ما تشترك، وبياناتك بتفضل محفوظة.
            </p>
            <p className="text-[12px] leading-5 text-muted">
              مثال الدفع بالبطاقة: 800 + 23.08 رسوم = 823.08 جنيه. الرسوم ممكن تختلف حسب وسيلة الدفع.
            </p>
          </div>
          <ul className="grid content-start gap-2 text-[13px] leading-5 sm:grid-cols-2">
            {PLAN_ITEMS.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <Check size={16} className="mt-0.5 shrink-0 text-brand" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

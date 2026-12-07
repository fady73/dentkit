import { CalendarCheck, CalendarClock, Check, CreditCard, Crown, Hourglass, RefreshCw } from "lucide-react";
import clsx from "clsx";
import { Banner, Card, Pill, buttonClass } from "@/components/ui";
import { ConfirmDelete } from "@/components/confirm-delete";
import { AutoCheckout } from "@/components/auto-checkout";
import { requireOwner } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { activeUsersCount, accessFrom, ordersThisCycle } from "@/lib/plan-access";
import { OPEN_TO_ALL, PLANS, getLimit, normalizePlanKey, planHighlights, planName, type PlanKey } from "@/lib/plans";
import { cairoToday, formatDateAr } from "@/lib/domain/dates";
import { NOUNS, formatCount } from "@/lib/domain/arabic";
import { ORDER_COUNT_MEANING } from "@/lib/domain/order-counts";
import { getOrderCounts } from "@/lib/order-counts";
import { cancelRenewal, resumeRenewal } from "./actions";

export const metadata = { title: "الاشتراك | DentKit" };

type LabPlanRow = {
  plan?: string;
  plan_expires_at?: string | null;
  plan_started_at?: string | null;
  plan_cancel_requested_at?: string | null;
};

export default async function SubscriptionPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const { checkout } = await searchParams;
  const ctx = await requireOwner();
  const supabase = await createClient();
  const today = cairoToday();

  // لو migration 018 لسه ما اتنفذتش بنقرا الأساسي بس
  let { data, error } = await supabase
    .from("labs")
    .select("plan, plan_expires_at, plan_started_at, plan_cancel_requested_at")
    .eq("id", ctx.lab.id)
    .maybeSingle();
  if (error) {
    ({ data } = await supabase.from("labs").select("plan, plan_expires_at").eq("id", ctx.lab.id).maybeSingle());
  }
  const row = (data ?? {}) as LabPlanRow;

  const bookedPlan: PlanKey = normalizePlanKey(row.plan) ?? "trial";
  const access = accessFrom(row.plan, row.plan_expires_at, today);
  const isPaid = bookedPlan !== "trial";
  const expired = access.expired;
  const cancelRequested = Boolean(row.plan_cancel_requested_at);
  const expiresAt = row.plan_expires_at ?? null;
  const expiringSoon = isPaid && !expired && access.daysLeft !== null && access.daysLeft <= 7;

  const [cycleInfo, usersUsed, counts] = await Promise.all([
    ordersThisCycle(supabase),
    activeUsersCount(supabase),
    getOrderCounts(),
  ]);
  const ordersUsed = cycleInfo.used;
  const ordersLimit = getLimit(access, "orders_per_month");
  const usersLimit = getLimit(access, "users");


  const status = !isPaid
    ? { label: "تجربة", tone: "gray" as const }
    : expired
      ? { label: "منتهي", tone: "red" as const }
      : cancelRequested
        ? { label: "التجديد ملغي", tone: "amber" as const }
        : { label: "شغّال", tone: "green" as const };

  // التجربة فترتها 30 يوم بتتجدد تلقائياً والعداد بيبدأ من الصفر
  const freeStart = cycleInfo.start;
  const freeEnd = cycleInfo.end;
  const freeDaysLeft = cycleInfo.daysLeft;

  const renewalText = !isPaid
    ? "باقة التجربة بتتجدد تلقائياً كل 30 يوم من تاريخ تسجيلك، وعدّاد الطلبات بيبدأ من الصفر."
    : expired
      ? "الاشتراك انتهى. كلّمنا ونجدده لك."
      : cancelRequested
        ? expiresAt
          ? `طلبت إلغاء التجديد. الاشتراك هيكمل لحد ${formatDateAr(expiresAt)} وبعدها هترجع لباقة التجربة.`
          : "استلمنا طلب الإلغاء وهنوقف الاشتراك ونتواصل معاك."
        : "التجديد بيتم من خلالنا: كلّمنا قبل ما الاشتراك ينتهي وبنمدده لك. ومفيش خصم تلقائي.";

  const remainingText = !isPaid
    ? formatCount(freeDaysLeft, NOUNS.day)
    : isPaid && !expired && access.daysLeft !== null
      ? access.daysLeft === 0
        ? "ينتهي النهارده"
        : formatCount(access.daysLeft, NOUNS.day)
      : "—";

  const stats = [
    {
      icon: CalendarCheck,
      label: "بداية الاشتراك",
      value: !isPaid ? formatDateAr(freeStart) : row.plan_started_at ? formatDateAr(row.plan_started_at) : "—",
    },
    {
      icon: CalendarClock,
      label: "نهاية الاشتراك",
      value: !isPaid
        ? formatDateAr(freeEnd)
        : expiresAt
          ? formatDateAr(expiresAt)
          : "من غير تاريخ انتهاء",
    },
    { icon: Hourglass, label: "المتبقي", value: remainingText },
  ];

  return (
    <div className="flex flex-col gap-6">
      {checkout === "pro" ? <AutoCheckout /> : null}
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-lg bg-h-e9edff text-brand">
          <CreditCard size={24} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">الاشتراك</h1>
          <p className="text-[13px] text-muted">باقتك الحالية، مواعيد الاشتراك، والتجديد</p>
        </div>
      </div>

      {expired ? (
        <Banner tone="warn">
          اشتراكك في باقة {planName(bookedPlan)} انتهى
          {expiresAt ? ` يوم ${formatDateAr(expiresAt)}` : ""}. المعمل دلوقتي على باقة التجربة.
        </Banner>
      ) : null}
      {expiringSoon && !cancelRequested ? (
        <Banner tone="warn">
          اشتراكك هينتهي {access.daysLeft === 0 ? "النهارده" : `بعد ${formatCount(access.daysLeft ?? 0, NOUNS.day)}`}. كلّمنا قبل كده عشان ما يرجعش لباقة التجربة.
        </Banner>
      ) : null}

      <Card className="overflow-hidden border-transparent">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-h-f1f3ff/70 px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-xl bg-brand text-white">
              <Crown size={24} />
            </span>
            <div>
              <p className="text-[13px] text-muted">باقتك الحالية</p>
              <h2 className="text-2xl font-semibold">{planName(bookedPlan)}</h2>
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
            <p className="max-w-2xl leading-7">
              <span className="text-[13px] text-muted">التجديد: </span>
              {renewalText}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <form action="/api/xpay/checkout" method="post">
              <input type="hidden" name="plan" value="pro" />
              <button className={buttonClass("primary")}>
                {isPaid ? "جدّد الاشتراك — 800 جنيه + رسوم الدفع" : "اشترك الآن — 800 جنيه + رسوم الدفع"}
              </button>
            </form>
            {isPaid && !expired && !cancelRequested ? (
              <ConfirmDelete
                action={cancelRenewal}
                fields={{}}
                triggerLabel="إلغاء التجديد"
                title="إلغاء تجديد الاشتراك؟"
                description={
                  expiresAt
                    ? `اشتراكك هيكمل لحد ${formatDateAr(expiresAt)} بكل مميزاته، وبعدها المعمل هيرجع لباقة التجربة. تقدر تتراجع قبل التاريخ ده.`
                    : "هنوقف الاشتراك ونتواصل معاك. تقدر تتراجع قبل ما نكمل."
                }
                confirmLabel="نعم، ألغِ التجديد"
              />
            ) : null}
            {isPaid && cancelRequested && !expired ? (
              <form action={resumeRenewal}>
                <button className={buttonClass("secondary")}>تراجع عن الإلغاء</button>
              </form>
            ) : null}
          </div>
        </div>
        <div className="border-t border-line bg-h-f8f9fc px-6 py-4 text-[13px] leading-6 text-muted">
          <span className="font-semibold text-foreground">توضيح السعر: </span>
          الاشتراك 800 جنيه. رسوم معالجة XPay يضيفها مزود الدفع وتظهر قبل التأكيد؛ مثال رسوم البطاقة الحالية 23.08 جنيه، فيكون الإجمالي 823.08 جنيه. قد تختلف الرسوم حسب وسيلة الدفع.
        </div>
      </Card>

      <Card className="border-transparent p-6">
        <h2 className="mb-4 text-lg font-semibold">الاستخدام في الفترة دي</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Usage
            label="الطلبات"
            used={ordersUsed}
            max={ordersLimit}
            hint={`الطلبات اللي اتسجلت من ${formatDateAr(cycleInfo.start)} لحد النهارده، وده اللي بيتحسب على حد الباقة (حتى لو اتلغى بعدين، لأنه اتسجل).`}
          />
          <Usage label="المستخدمين" used={usersUsed} max={usersLimit} hint="الحسابات الشغالة في المعمل دلوقتي." />
        </div>
        <p className="mt-4 text-[13px] text-muted">
          إجمالي طلبات المعمل من البداية: {formatCount(counts.total, NOUNS.order)} ({ORDER_COUNT_MEANING.total})، منهم{" "}
          {formatCount(counts.open, NOUNS.order)} مفتوح.
        </p>
      </Card>

      <section aria-labelledby="plans-heading" className="overflow-hidden rounded-2xl border border-line bg-h-ffffff shadow-sm">
        <div className="border-b border-line bg-h-f8f9fc px-5 py-5 sm:px-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[12px] font-semibold tracking-wide text-brand">اختَر ما يناسب مرحلة نمو معملك</p>
              <h2 id="plans-heading" className="mt-1 text-xl font-bold tracking-tight">
                باقات الاشتراك
              </h2>
              <p className="mt-1 text-[13px] text-muted">ابدأ مجانًا، وعندما تحتاج كل الأدوات فعّل الباقة المدفوعة.</p>
            </div>
            <p className="text-[12px] text-muted">يمكنك الترقية في أي وقت</p>
          </div>
        </div>
        <div className="grid items-stretch gap-5 p-5 sm:grid-cols-2 sm:p-6">
          {PLANS.filter((plan) => plan.key === "trial" || plan.key === "pro").map((plan) => {
            const current = plan.key === access.plan;
            const paid = plan.key === "pro";
            return (
              <Card
                key={plan.key}
                className={clsx(
                  "relative flex flex-col overflow-hidden rounded-xl p-5",
                  paid
                    ? "border-brand bg-gradient-to-b from-h-eef6f5 to-h-ffffff shadow-lg ring-1 ring-brand/20"
                    : "border-line bg-h-ffffff",
                  current && "ring-2 ring-brand",
                )}
              >
                {paid ? <div className="absolute inset-x-0 top-0 h-1 bg-brand" /> : null}
                <div className="flex min-h-7 items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {paid ? <Crown size={19} className="text-brand" aria-hidden /> : null}
                    <h3 className="text-lg font-bold">{paid ? "الباقة المدفوعة" : "الباقة المجانية"}</h3>
                  </div>
                  {current ? <Pill tone="blue">باقتك الحالية</Pill> : paid ? <Pill tone="blue">الأكثر اختيارًا</Pill> : null}
                </div>
                <p className="mt-2 min-h-10 text-[13px] leading-5 text-muted">
                  {paid ? "كل أدوات DentKit لإدارة المعمل بدون قيود." : "جرّب الأساسيات وابدأ إدارة طلباتك بسهولة."}
                </p>
                <div className={clsx("mt-4 rounded-xl px-4 py-3", paid ? "bg-h-ffffff/80" : "bg-h-f8f9fc")}>
                  {paid ? (
                    <p className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-bold tracking-tight">800</span>
                      <span className="font-semibold">جنيه</span>
                      <span className="text-[12px] text-muted">/ شهريًا</span>
                    </p>
                  ) : (
                    <p className="text-2xl font-bold tracking-tight">مجانًا</p>
                  )}
                  <p className="mt-1 text-[12px] text-muted">{paid ? "+ رسوم معالجة الدفع تُعرض قبل التأكيد" : "بدون بطاقة أو التزام بالدفع"}</p>
                </div>
                <div className="mt-4 flex flex-1 flex-col gap-4 border-t border-line/80 pt-4 text-[13px] leading-5">
                  <p className="text-[12px] font-semibold text-foreground">يشمل:</p>
                  <ul className="flex flex-col gap-2">
                    {planHighlights(plan)
                      .filter((item) => !item.soon)
                      .map((item) => (
                        <li key={item.text} className="flex items-start gap-2">
                          <Check size={16} className="mt-0.5 shrink-0 text-brand" />
                          <span>{item.text}</span>
                        </li>
                      ))}
                  </ul>
                  {planHighlights(plan).some((item) => item.soon) ? (
                    <div className="rounded-lg bg-h-fffaeb/70 p-3">
                      <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-warn">
                        <Hourglass size={14} />
                        جاي قريب
                      </p>
                      <ul className="flex flex-col gap-1 text-muted">
                        {planHighlights(plan)
                          .filter((item) => item.soon)
                          .map((item) => (
                            <li key={item.text} className="flex items-start gap-2">
                              <span className="mt-2 size-1 shrink-0 rounded-full bg-h-98a2b3" />
                              <span>{item.text}</span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
                <div className="mt-5">
                  {!current && paid ? (
                    <form action="/api/xpay/checkout" method="post">
                      <input type="hidden" name="plan" value="pro" />
                      <button className={clsx(buttonClass("primary", "sm"), "w-full")}>فعّل الباقة المدفوعة</button>
                    </form>
                  ) : current ? (
                    <p className="rounded-lg bg-h-ffffff px-3 py-2 text-center text-[13px] font-medium text-brand">أنت تستخدم هذه الباقة الآن</p>
                  ) : (
                    <p className="rounded-lg border border-line px-3 py-2 text-center text-[13px] text-muted">ابدأ بها فور إنشاء حسابك</p>
                  )}
                </div>
                {paid ? (
                  <p className="mt-3 text-center text-[12px] leading-5 text-muted">مثال الدفع بالبطاقة: 800 + 23.08 رسوم = 823.08 جنيه. قد تختلف الرسوم حسب وسيلة الدفع.</p>
                ) : null}
              </Card>
            );
          })}
        </div>
        <p className="border-t border-line px-5 py-4 text-[13px] text-muted sm:px-6">
          مفتوح في كل الباقات: {OPEN_TO_ALL.join("، ")}.
        </p>
      </section>
    </div>
  );
}

function Usage({ label, used, max, hint }: { label: string; used: number; max: number | null; hint?: string }) {
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const full = max !== null && used >= max;
  return (
    <div className="rounded-xl bg-h-f8f9fc p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] text-muted">{label}</span>
        <span className={clsx("font-semibold", full && "text-danger")}>
          {used} {max === null ? "(من غير حد)" : `من ${max}`}
        </span>
      </div>
      {max !== null ? (
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-h-e4e7ec">
          <div className={clsx("h-full rounded-full", full ? "bg-danger" : "bg-brand")} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      {hint ? <p className="mt-2 text-[12px] leading-5 text-muted">{hint}</p> : null}
    </div>
  );
}

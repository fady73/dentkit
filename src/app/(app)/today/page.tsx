import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlarmClock,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Inbox,
  Plus,
  PlayCircle,
  Printer,
  Wallet,
} from "lucide-react";
import clsx from "clsx";
import { Card, CardTitle, OrderStatusBadge, buttonClass, tdClass, thClass, trClass } from "@/components/ui";
import { cookies } from "next/headers";
import { skipOnboarding } from "./actions";
import { ONBOARDING_COOKIE, TOUR_QUERY, setupSteps } from "@/lib/onboarding";
import { requireSession } from "@/lib/session";
import { driveAccountEmail, googleDriveConfigured } from "@/lib/drive";
import { hasAdminKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { catalogNames, getCatalog } from "@/lib/queries";
import { cairoToday, formatDateAr, formatRelativeDay } from "@/lib/domain/dates";
import { isLate, type OrderStatus } from "@/lib/domain/status";
import { NOUNS, formatCount, unitAr } from "@/lib/domain/arabic";
import { ORDER_COUNT_MEANING } from "@/lib/domain/order-counts";
import { countedOrders, getOrderCounts } from "@/lib/order-counts";
import { LOWER_ORDER, UPPER_ORDER, formatTeeth } from "@/lib/domain/teeth";
import { orderCode } from "@/lib/types";

export const metadata = { title: "نظرة عامة | DentKit" };

type DoctorRef = { name: string; clinic: string | null };

type OpenOrder = {
  id: string;
  number: number;
  procedure_code: string;
  teeth: string[];
  due_date: string;
  status: OrderStatus;
  doctor: DoctorRef | DoctorRef[] | null;
};

const TABS = [
  { key: "all", label: "الكل" },
  { key: "late", label: "المتأخر" },
  { key: "today", label: "مطلوب اليوم" },
  { key: "ready", label: "جاهز" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const EXPORT_STATUS: Record<TabKey, string> = { all: "", late: "?status=late", today: "", ready: "?status=ready" };

function doctorOf(order: OpenOrder): DoctorRef | null {
  return Array.isArray(order.doctor) ? (order.doctor[0] ?? null) : order.doctor;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

const PERIODS = [
  { key: "all", label: "الكل" },
  { key: "today", label: "اليوم" },
] as const;

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ f?: string; p?: string }> }) {
  const ctx = await requireSession();
  if (ctx.role === "technician") redirect("/orders");
  const { f, p } = await searchParams;
  // الكل هو الافتراضي: كل الطلبات المفتوحة. اليوم: اللي محتاج إجراء النهارده.
  const period: (typeof PERIODS)[number]["key"] = p === "today" ? "today" : "all";
  const supabase = await createClient();
  const today = cairoToday();
  const isOwner = ctx.role === "owner";
  // نفس قاعدة العد في كل الصفحات: من غير الملغي ومن غير طلبات الدكاترة اللي لسه ما اتأكدتش
  const [{ data: open }, { data: arrivedRows }, orderCount, doctorCount, priceCount, firstDoctor, catalog, counts] =
    await Promise.all([
      countedOrders(
        supabase.from("orders").select("id, number, procedure_code, teeth, due_date, status, doctor:doctors(name, clinic)"),
      )
        .neq("status", "delivered")
        .order("due_date")
        .limit(500),
      countedOrders(supabase.from("orders").select("id, doctor_id")).eq("received_on", today).limit(500),
      supabase.from("orders").select("id", { count: "exact", head: true }),
      supabase.from("doctors").select("id", { count: "exact", head: true }),
      isOwner
        ? supabase.from("doctor_prices").select("doctor_id", { count: "exact", head: true })
        : Promise.resolve({ count: 0 }),
      supabase.from("doctors").select("id").order("created_at").limit(1).maybeSingle(),
      getCatalog(),
      getOrderCounts(),
    ]);

  const orders = (open ?? []) as unknown as OpenOrder[];
  const late = orders.filter((o) => isLate({ dueDate: o.due_date, status: o.status, cancelled: false, today }));
  const dueToday = orders.filter((o) => o.due_date === today);
  const ready = orders.filter((o) => o.status === "ready");
  const inProgress = orders.filter((o) => o.status !== "ready");
  const actionable = orders
    .filter((o) => o.due_date <= today || o.status === "ready")
    .sort((a, b) => a.due_date.localeCompare(b.due_date));

  const lists: Record<TabKey, OpenOrder[]> = { all: period === "all" ? orders : actionable, late, today: dueToday, ready };
  const pageHref = (filter?: string, nextPeriod: string = period) => {
    const query = new URLSearchParams();
    if (nextPeriod === "today") query.set("p", "today");
    if (filter && filter !== "all") query.set("f", filter);
    const qs = query.toString();
    return qs ? `/today?${qs}` : "/today";
  };
  const tab: TabKey = TABS.some((t) => t.key === f) ? (f as TabKey) : "all";
  const shown = lists[tab];
  const needsAction = shown.slice(0, 15);

  const names = catalogNames(catalog);

  const onboardingSkipped = (await cookies()).get(ONBOARDING_COOKIE)?.value === "1";
  if (isOwner && !onboardingSkipped && (orderCount.count ?? 0) === 0) {
    // جوجل درايف: الخطوة بتظهر بس لو الربط متاح على السيرفر
    const driveOn = googleDriveConfigured() && hasAdminKey();
    const steps = setupSteps(
      {
        doctors: doctorCount.count ?? 0,
        prices: priceCount.count ?? 0,
        orders: orderCount.count ?? 0,
        labInfo: Boolean(ctx.lab.phone?.trim() && ctx.lab.address?.trim()),
        drive: !driveOn ? "off" : (await driveAccountEmail(ctx.lab.id)) ? "done" : "todo",
      },
      firstDoctor.data?.id ?? null,
    );
    const doneCount = steps.filter((step) => step.done).length;
    // الخطوة الجاية بس زرارها أساسي، عشان يبان يبدأ منين
    const nextIndex = steps.findIndex((step) => !step.done);

    return (
      <>
        <div className="mb-6">
          <h1 className="text-2xl font-semibold">نظرة عامة</h1>
          <p className="mt-1 text-muted">{formatDateAr(today)}</p>
        </div>
        {/* العلامة دي (NEW_LAB_MARKER) بتخلي الجولة الإرشادية تبدأ لوحدها أول مرة */}
        <div data-onboarding-new="">
        <Card className="mx-auto max-w-3xl">
          <CardTitle aside={<span className="text-[13px] font-medium text-muted">{doneCount} من {steps.length}</span>}>
            جهّز معملك في {steps.length} خطوات
          </CardTitle>
          <div className="border-b border-line px-5 py-4">
            <p className="text-sm leading-6 text-h-3e4948">
              DentKit ماشي كده: <strong className="text-ink">الدكتور</strong> يبعتلك شغل ← تسجّله{" "}
              <strong className="text-ink">طلب</strong> ← تتابعه لحد ما يتسلم ← يتضاف على{" "}
              <strong className="text-ink">حساب الدكتور</strong> لوحده. الخطوات دي بتجهّز ده كله، وكل الإعدادات بعد كده
              في <Link href="/settings" className="font-medium text-brand hover:underline">الإعدادات</Link>.
            </p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-h-f2f4f7">
              <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
            </div>
          </div>
          <ul className="divide-y divide-line">
            {steps.map((step, index) => (
              <li key={step.title} className={clsx("flex items-start gap-4 px-5 py-4", index === nextIndex && "bg-h-e6f4f3/40")}>
                <span
                  className={clsx(
                    "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                    step.done ? "bg-h-ecfdf3 text-ok" : "bg-h-e6f4f3 text-brand",
                  )}
                >
                  {step.done ? <Check size={18} /> : index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={clsx("text-base font-medium", step.done && "text-muted line-through")}>{step.title}</p>
                  {step.done ? null : <p className="mt-0.5 text-sm leading-6 text-muted">{step.why}</p>}
                </div>
                <Link
                  href={step.href}
                  className={clsx(buttonClass(index === nextIndex ? "primary" : "secondary", "sm"), "mt-0.5")}
                >
                  {step.action}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-5 py-3 text-[13px] font-medium">
            <Link href={`/today?${TOUR_QUERY}=1`} className="inline-flex items-center gap-1.5 text-brand hover:underline">
              <PlayCircle size={16} />
              فرجني البرنامج في دقيقة
            </Link>
            <Link href="/help" className="inline-flex items-center gap-1.5 text-brand hover:underline">
              <BookOpen size={16} />
              شرح كامل: إزاي أبدأ
            </Link>
          </div>
          <form action={skipOnboarding} className="border-t border-line px-5 py-3 text-end">
            <button type="submit" className="text-[13px] font-medium text-muted hover:text-brand hover:underline">
              تخطي الخطوات دي
            </button>
          </form>
        </Card>
        </div>
      </>
    );
  }

  // تفاصيل التذييل في كروت الأرقام
  const oldestLate = late[0];
  const oldestLateDoctor = oldestLate ? doctorOf(oldestLate) : null;
  const oldestLateDays = oldestLate ? Math.max(1, daysBetween(oldestLate.due_date, today)) : 0;
  const todayReady = dueToday.filter((o) => o.status === "ready").length;
  // أقدم طلب جاهز: من آخر مرة الطلب دخل حالة "جاهز" في سجل الحالات
  let oldestReadyDays: number | null = null;
  if (ready.length) {
    const { data: readyEvents } = await supabase
      .from("order_events")
      .select("order_id, created_at")
      .in("order_id", ready.map((o) => o.id))
      .eq("to_status", "ready");
    const readySince = new Map<string, string>();
    for (const event of (readyEvents ?? []) as { order_id: string; created_at: string }[]) {
      const current = readySince.get(event.order_id);
      if (!current || event.created_at > current) readySince.set(event.order_id, event.created_at);
    }
    const oldest = [...readySince.values()].sort()[0];
    if (oldest) {
      const day = new Date(oldest).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
      oldestReadyDays = Math.max(0, daysBetween(day, today));
    }
  }
  const arrivedList = arrivedRows ?? [];
  const arrivedDoctors = new Set(arrivedList.map((row) => row.doctor_id)).size;

  const cards = [
    {
      key: "late",
      label: "طلبات متأخرة",
      hint: ORDER_COUNT_MEANING.late,
      value: late.length,
      unit: unitAr(late.length, NOUNS.order),
      chip: late.length ? "يحتاج تسليم فوري" : "ولا طلب متأخر",
      footerStart: oldestLateDoctor ? `أقدم طلب: ${oldestLateDoctor.name}` : "كله في ميعاده",
      footerEnd: oldestLate ? `متأخر ${formatCount(oldestLateDays, NOUNS.day)}` : "",
      href: "/orders?status=late",
      icon: Clock,
      bar: "bg-danger",
      iconBox: "bg-h-fef3f2 text-danger",
      chipTone: "bg-h-fef3f2 text-danger",
      number: "text-danger",
    },
    period === "all"
      ? {
          key: "progress",
          label: "قيد التنفيذ",
          hint: ORDER_COUNT_MEANING.inProgress,
          value: inProgress.length,
          unit: unitAr(inProgress.length, NOUNS.order),
          chip: "شغل جاري",
          // عشان الرقم ده والجدول تحت (اللي فيه الجاهز كمان) يبقوا مفهومين مع بعض
          footerStart: `+ ${formatCount(ready.length, NOUNS.order)} جاهز`,
          footerEnd: `= ${formatCount(orders.length, NOUNS.order)} مفتوح`,
          href: "/orders",
          icon: AlarmClock,
          bar: "bg-warn",
          iconBox: "bg-h-fffaeb text-warn",
          chipTone: "bg-h-fffaeb text-warn",
          number: "text-warn",
        }
      : {
          key: "today",
          label: "تسليمه اليوم",
          hint: ORDER_COUNT_MEANING.dueToday,
          value: dueToday.length,
          unit: unitAr(dueToday.length, NOUNS.order),
          chip: "مجدول اليوم",
          footerStart: "جاهز منها",
          footerEnd: `${todayReady} من ${dueToday.length}`,
          href: `/orders?from=${today}&to=${today}`,
          icon: AlarmClock,
          bar: "bg-warn",
          iconBox: "bg-h-fffaeb text-warn",
          chipTone: "bg-h-fffaeb text-warn",
          number: "text-warn",
        },
    {
      key: "ready",
      label: "جاهز للتسليم",
      hint: ORDER_COUNT_MEANING.ready,
      value: ready.length,
      unit: unitAr(ready.length, NOUNS.order),
      chip: "بانتظار الاستلام",
      footerStart: ready.length ? "أقدم طلب جاهز" : "مفيش طلبات جاهزة",
      footerEnd:
        oldestReadyDays === null
          ? ""
          : oldestReadyDays === 0
            ? "جهز النهارده"
            : `مستني من ${formatCount(oldestReadyDays, NOUNS.day)}`,
      href: "/orders?status=ready",
      icon: CheckCircle2,
      bar: "bg-ok",
      iconBox: "bg-h-ecfdf3 text-ok",
      chipTone: "bg-h-ecfdf3 text-ok",
      number: "text-ok",
    },
    period === "all"
      ? {
          key: "total",
          label: "إجمالي الطلبات",
          hint: ORDER_COUNT_MEANING.total,
          value: counts.total,
          unit: unitAr(counts.total, NOUNS.order),
          chip: "كل الفترات",
          footerStart: `${formatCount(counts.open, NOUNS.order)} مفتوح · ${formatCount(counts.delivered, NOUNS.order)} اتسلم`,
          footerEnd: counts.cancelled ? `الملغي (${counts.cancelled}) مش محسوب` : "",
          href: "/orders",
          icon: Inbox,
          bar: "bg-brand",
          iconBox: "bg-h-e6f4f3 text-brand",
          chipTone: "bg-h-e6f4f3 text-brand",
          number: "text-ink",
        }
      : {
          key: "arrived",
          label: "واصله اليوم",
          hint: "طلبات اتسجلت النهارده (من غير الملغي)",
          value: arrivedList.length,
          unit: unitAr(arrivedList.length, NOUNS.order),
          chip: "طلبات مستلمة",
          footerStart: "من عيادات",
          footerEnd: formatCount(arrivedDoctors, NOUNS.doctor),
          href: `/orders?from=${today}&to=${today}`,
          icon: Inbox,
          bar: "bg-brand",
          iconBox: "bg-h-e6f4f3 text-brand",
          chipTone: "bg-h-e6f4f3 text-brand",
          number: "text-ink",
        },
  ];

  // توزيع الأسنان في الطلبات المفتوحة: الأولوية للمتأخر ثم الجاهز ثم قيد التنفيذ
  const toothState = new Map<string, "late" | "ready" | "progress">();
  const rank = { progress: 1, ready: 2, late: 3 } as const;
  for (const order of orders) {
    const state = late.includes(order) ? "late" : order.status === "ready" ? "ready" : "progress";
    for (const tooth of order.teeth) {
      const current = toothState.get(tooth);
      if (!current || rank[state] > rank[current]) toothState.set(tooth, state);
    }
  }
  const toothCounts = { progress: 0, ready: 0, late: 0 };
  for (const state of toothState.values()) toothCounts[state] += 1;

  const toothClass = (tooth: string) => {
    const state = toothState.get(tooth);
    if (state === "late") return "bg-danger text-white border-danger";
    if (state === "ready") return "bg-ok text-white border-ok";
    if (state === "progress") return "bg-brand text-white border-brand";
    return "bg-h-ffffff text-muted border-line";
  };

  const exportHref = `/api/orders/export${EXPORT_STATUS[tab]}`;

  return (
    <>
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[13px] text-muted">
            <span>لوحة التحكم الرئيسية</span>
            <span>/</span>
            <span className="font-medium text-ink">{period === "all" ? "سير العمل" : "سير عمل اليوم"}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold sm:text-2xl">
              {period === "all" ? "نظرة عامة على كل الطلبات" : "نظرة عامة على تشغيل اليوم"}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-h-e6f4f3 px-2.5 py-1 text-[13px] font-medium text-brand">
              <span className="size-2 animate-pulse rounded-full bg-brand" />
              مباشر — {formatDateAr(today)}
            </span>
          </div>
          <p className="mt-2 text-muted">متابعة مراحل الإنتاج وتنبيهات التأخير وأذونات التسليم لعيادات الأسنان.</p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg bg-h-e9edff p-1" role="tablist" aria-label="الفترة">
            {PERIODS.map((item) => (
              <Link
                key={item.key}
                href={pageHref(undefined, item.key)}
                role="tab"
                aria-selected={period === item.key}
                className={clsx(
                  "rounded px-4 py-1.5 text-sm font-medium transition-all",
                  period === item.key ? "bg-brand text-white shadow-sm" : "text-h-3e4948 hover:bg-h-ffffff hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            ))}
          </div>
          <Link href="/orders/new" className={buttonClass("primary")}>
            <Plus size={18} />
            استلام طلب جديد
          </Link>
        </div>
      </div>
      <div className="mb-8 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.key} href={card.href} className="block">
              <Card className="relative h-full overflow-hidden p-5 transition-shadow hover:shadow-md">
                <span className={clsx("absolute inset-x-0 top-0 h-1", card.bar)} />
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{card.label}</p>
                    <p className="mt-0.5 text-[13px] text-muted">{card.hint}</p>
                  </div>
                  <span className={clsx("flex size-10 shrink-0 items-center justify-center rounded-lg", card.iconBox)}>
                    <Icon size={20} />
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className={clsx("text-4xl font-semibold", card.number)}>{card.value}</span>
                  <span className="text-muted">{card.unit}</span>
                  <span className={clsx("ms-auto rounded-full px-2.5 py-0.5 text-[12px] font-medium", card.chipTone)}>
                    {card.chip}
                  </span>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3 text-[13px]">
                  <span className="truncate text-muted">{card.footerStart}</span>
                  <span className="shrink-0 font-medium">{card.footerEnd}</span>
                </div>
              </Card>
            </Link>
          );
        })}
      </div>

      <div className="mb-8 grid gap-6 xl:grid-cols-4">
        <Card className="overflow-hidden xl:col-span-3">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold">
                  {period === "all" ? "كل الطلبات المفتوحة" : "طلبات تحتاج إجراء فوري"}
                </h2>
                <span
                  className={clsx(
                    "rounded-full px-2.5 py-0.5 text-[12px] font-medium",
                    period === "all" ? "bg-h-e6f4f3 text-brand" : "bg-h-fef3f2 text-danger",
                  )}
                >
                  {period === "all" ? `${orders.length} مفتوح` : `${actionable.length} عاجل`}
                </span>
              </div>
              <p className="mt-1 text-[13px] text-muted">
                {period === "all"
                  ? "قيد التنفيذ + جاهز، من غير الملغي. الأقرب ميعاداً الأول."
                  : "المتأخر والجاهز ومواعيد تسليم اليوم حسب الأولوية."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {TABS.map((t) => (
                <Link
                  key={t.key}
                  href={pageHref(t.key)}
                  className={clsx(
                    "rounded-full px-3 py-1 text-[13px]",
                    tab === t.key
                      ? "bg-brand text-white"
                      : "bg-h-f2f4f7 text-h-475467 hover:bg-h-e4e7ec",
                  )}
                >
                  {t.label} ({lists[t.key].length})
                </Link>
              ))}
              <a href={exportHref} className={buttonClass("secondary", "sm")}>
                <Download size={14} />
                تصدير CSV
              </a>
            </div>
          </div>

          {needsAction.length ? (
            <>
            <ul className="divide-y divide-line md:hidden">
              {needsAction.map((order) => {
                const doctor = doctorOf(order);
                const isLateRow = isLate({
                  dueDate: order.due_date,
                  status: order.status,
                  cancelled: false,
                  today,
                });
                const isToday = order.due_date === today;
                return (
                  <li
                    key={order.id}
                    className={clsx(
                      "relative px-4 py-3.5",
                      isLateRow && "bg-h-fef3f2/80",
                      !isLateRow && order.status === "ready" && "bg-h-ecfdf3/70",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/orders/${order.id}`}
                          className="flex items-center gap-2 font-semibold text-brand after:absolute after:inset-0"
                        >
                          <span
                            className={clsx(
                              "size-2 rounded-full",
                              isLateRow ? "bg-danger" : isToday ? "bg-warn" : "bg-transparent",
                            )}
                          />
                          <span dir="ltr">{orderCode(order.number)}</span>
                        </Link>
                        <p className="mt-0.5 truncate text-sm text-ink">
                          {doctor?.name ?? "—"}
                          {doctor?.clinic ? ` · ${doctor.clinic}` : ""}
                        </p>
                      </div>
                      <OrderStatusBadge status={order.status} late={isLateRow} />
                    </div>
                    <p className="mt-1.5 text-[13px] text-muted">
                      {names[order.procedure_code] ?? order.procedure_code} ·{" "}
                      <span dir="ltr">{formatTeeth(order.teeth)}</span>
                    </p>
                    <p
                      className={clsx(
                        "mt-1 text-[13px]",
                        isLateRow ? "font-medium text-danger" : isToday ? "font-medium text-warn" : "text-muted",
                      )}
                    >
                      تسليم: {formatRelativeDay(order.due_date, today)}
                      {isLateRow ? " (متأخر)" : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={thClass}>رقم الطلب</th>
                    <th className={thClass}>الدكتور والعيادة</th>
                    <th className={thClass}>نوع التركيبة</th>
                    <th className={thClass}>الأسنان (FDI)</th>
                    <th className={thClass}>ميعاد التسليم</th>
                    <th className={thClass}>الحالة</th>
                    <th className={thClass}>الإجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {needsAction.map((order) => {
                    const doctor = doctorOf(order);
                    const isLateRow = isLate({
                  dueDate: order.due_date,
                  status: order.status,
                  cancelled: false,
                  today,
                });
                    const isToday = order.due_date === today;
                    return (
                      <tr
                        key={order.id}
                        className={clsx(
                          "transition-colors hover:bg-h-f1f3ff/70",
                          isLateRow ? "bg-h-fef3f2/80" : order.status === "ready" ? "bg-h-ecfdf3/70" : trClass,
                        )}
                      >
                        <td className={`${tdClass} font-medium`}>
                          <span className="flex items-center gap-2">
                            <span
                              className={clsx(
                                "size-2 rounded-full",
                                isLateRow ? "bg-danger" : isToday ? "bg-warn" : "bg-transparent",
                              )}
                            />
                            <span dir="ltr">{orderCode(order.number)}</span>
                          </span>
                        </td>
                        <td className={tdClass}>
                          <span className="block font-medium">{doctor?.name ?? "—"}</span>
                          {doctor?.clinic ? (
                            <span className="block text-[13px] text-muted">{doctor.clinic}</span>
                          ) : null}
                        </td>
                        <td className={tdClass}>{names[order.procedure_code] ?? order.procedure_code}</td>
                        <td className={tdClass}>
                          <span className="inline-flex items-center rounded bg-h-f2f4f7 px-2 py-0.5 text-xs font-medium" dir="ltr">
                            {formatTeeth(order.teeth)}
                          </span>
                        </td>
                        <td
                          className={clsx(
                            tdClass,
                            isLateRow ? "font-medium text-danger" : isToday ? "font-medium text-warn" : "text-muted",
                          )}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            {isLateRow ? <AlertTriangle size={14} /> : isToday ? <Clock size={14} /> : null}
                            {formatRelativeDay(order.due_date, today)}
                            {isLateRow ? " (متأخر)" : ""}
                          </span>
                        </td>
                        <td className={tdClass}>
                          <OrderStatusBadge status={order.status} late={isLateRow} />
                        </td>
                        <td className={tdClass}>
                          <Link href={`/orders/${order.id}`} className={buttonClass("secondary", "sm")}>
                            فتح
                            <ArrowLeft size={14} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-h-ecfdf3 text-ok">
                <CheckCircle2 size={24} />
              </span>
              <p className="font-medium">مفيش حاجة تحتاج إجراء في الفلتر ده</p>
              <p className="text-[13px] text-muted">كل الطلبات ماشية في ميعادها.</p>
            </div>
          )}

          {shown.length > 0 ? (
            <div className="border-t border-line bg-h-f9fafb px-5 py-3 text-[13px] text-muted">
              <span>
                عرض {needsAction.length} من إجمالي {formatCount(shown.length, NOUNS.order)}
              </span>
              {shown.length > needsAction.length ? (
                <Link href="/orders" className="ms-3 font-medium text-brand hover:underline">
                  كل الطلبات
                </Link>
              ) : null}
            </div>
          ) : null}
        </Card>

        <div className="space-y-6">

          <Card className="p-5">
            <h3 className="mb-3 font-semibold">إجراءات سريعة</h3>
            <div className="flex flex-col gap-2">
              <Link href="/orders/new" className={buttonClass("primary")}>
                <Plus size={18} />
                طلب جديد
              </Link>
              <Link href="/orders?status=late" className={buttonClass("secondary")}>
                <Clock size={18} />
                الطلبات المتأخرة
              </Link>
              {isOwner ? (
                <Link href="/accounts" className={buttonClass("secondary")}>
                  <Wallet size={18} />
                  الحسابات
                </Link>
              ) : null}
            </div>
          </Card>
        </div>
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold">توزيع الأسنان في الطلبات الجارية</h3>
            <p className="mt-1 text-[13px] text-muted">
              نظرة سريعة على الأسنان في الطلبات المفتوحة حسب النظام الدولي FDI.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[13px]">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-brand" />
              قيد التنفيذ ({toothCounts.progress})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-ok" />
              جاهز ({toothCounts.ready})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-danger" />
              متأخر ({toothCounts.late})
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3 overflow-x-auto pb-2" dir="ltr">
          {[UPPER_ORDER, LOWER_ORDER].map((arch, archIndex) => (
            <div key={archIndex} className="mx-auto flex w-max items-center gap-3">
              {[arch.slice(0, 8), arch.slice(8)].map((quadrant, quadrantIndex) => (
                <div key={quadrantIndex} className="flex gap-1.5">
                  {quadrant.map((tooth) => (
                    <span
                      key={tooth}
                      title={`سنة ${tooth}`}
                      className={clsx(
                        "flex h-9 w-8 items-center justify-center rounded-md border text-[11px] font-semibold",
                        toothClass(tooth),
                      )}
                    >
                      {tooth}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { hasAdminKey } from "@/lib/supabase/admin";
import { resolveTrackTarget } from "@/lib/doctor-link";
import { isLabPageOrderToken } from "@/lib/request-tracking-data";
import {
  CalendarDays,
  Check,
  CheckCheck,
  ClipboardList,
  Cog,
  MessageCircle,
  PackageCheck,
  PenTool,
  Palette,
  Phone,
  Smile,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import clsx from "clsx";
import { AutoRefresh } from "@/components/auto-refresh";
import { PushOptIn } from "@/components/push-opt-in";
import { ToothChart } from "@/components/tooth-chart";
import { createClient } from "@/lib/supabase/server";
import { getTrackAccess } from "@/lib/plan-access";
import { hasFeature } from "@/lib/plans";
import { SHADE_INFO } from "@/lib/domain/catalog";
import { formatDateAr, formatTimeAr, cairoToday } from "@/lib/domain/dates";
import { formatTeeth } from "@/lib/domain/teeth";
import { ORDER_STATUSES, STATUS_LABELS, isOrderStatus, statusIndex, type OrderStatus } from "@/lib/domain/status";
import { orderCode } from "@/lib/types";
import { whatsAppLink } from "@/lib/domain/phone";

// الرابط سري: مفيش فهرسة ومفيش إرسال الـ referrer
export const metadata: Metadata = {
  title: "تتبع الطلب",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Tracking = {
  lab_name: string;
  lab_phone: string | null;
  doctor_name: string;
  number: number;
  status: string;
  cancelled: boolean;
  kind: "normal" | "remake" | "repair";
  procedure: string;
  teeth: string[];
  shade: string;
  received_on: string;
  due_date: string;
  delivered_on: string | null;
  events: { to_status: string; at: string }[];
};

const KIND_LABELS = { normal: "", remake: "إعادة تصنيع", repair: "إصلاح" } as const;

const STATUS_ICONS: Record<OrderStatus, LucideIcon> = {
  receive: ClipboardList,
  design: PenTool,
  manufacture: Cog,
  ready: PackageCheck,
  delivered: CheckCheck,
};

const STATUS_HINTS: Record<OrderStatus, string> = {
  receive: "استلمنا الشغلانة وهنبدأ فيها قريب.",
  design: "الشغلانة في مرحلة التصميم دلوقتي.",
  manufacture: "الشغلانة بتتصنّع دلوقتي.",
  ready: "الشغلانة جاهزة للتسليم.",
  delivered: "الشغلانة اتسلمت.",
};

function shortDate(timestamp: string) {
  const day = cairoToday(new Date(timestamp));
  return `${formatDateAr(day).replace(/ \d{4}$/, "")}، ${formatTimeAr(timestamp)}`;
}

export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9]{32,128}$/.test(token)) notFound();

  // أوردر من صفحة المعمل: اللي معاه اللينك ممكن مايكونش الدكتور نفسه، فمفيش تحويل لبوابته ولا اشتراك في إشعاراته ولا اسمه
  const fromLabPage = await isLabPageOrderToken(token);
  if (hasAdminKey() && !fromLabPage) {
    const target = await resolveTrackTarget(token);
    if (target) permanentRedirect(`/d/${target.portalToken}/orders/${target.orderId}`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_order_tracking", { p_token: token });
  if (error) throw new Error("تعذر تحميل بيانات التتبع");
  if (!data) notFound();

  // صفحة المتابعة متاحة من باقة المعمل وفوق بس
  const access = await getTrackAccess(token);
  if (!hasFeature(access, "doctor_order_details")) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-page p-6">
        <div className="max-w-md rounded-2xl bg-h-ffffff p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold">صفحة المتابعة مش متاحة دلوقتي</h1>
          <p className="mt-3 leading-7 text-muted">
            المعمل ده مش مشترك في الباقة اللي فيها متابعة الطلب. كلّم المعمل مباشرة عشان يعرفك حالة طلبك.
          </p>
        </div>
      </div>
    );
  }

  const info = data as Tracking;
  const status: OrderStatus = isOrderStatus(info.status) ? info.status : "receive";
  const current = statusIndex(status);
  const delivered = status === "delivered";
  const code = orderCode(info.number);
  const stepTime = (step: OrderStatus) => info.events.find((event) => event.to_status === step)?.at;
  const StatusIcon = STATUS_ICONS[status];
  const percent = delivered ? 100 : Math.round(((current + 1) / ORDER_STATUSES.length) * 100);
  const shadeColor = SHADE_INFO[info.shade]?.color;
  const doneTone = status === "ready" || delivered;
  const waNumber = info.lab_phone;
  const dueLabel = delivered ? "اتسلم يوم" : "ميعاد التسليم المتوقع";
  const dueValue = formatDateAr(delivered && info.delivered_on ? info.delivered_on : info.due_date);

  return (
    <div className="min-h-screen bg-page">
      <AutoRefresh everySeconds={30} />

      <header className="bg-gradient-to-b from-brand-dark to-brand-active px-4 pb-24 pt-6 text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-xl font-bold text-brand-dark shadow">
            {info.lab_name.trim().charAt(0).toUpperCase() || "م"}
          </span>
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{info.lab_name}</p>
            <p className="text-[13px] text-[#c9d6d5]">تتبع حالة شغلانتك لحظة بلحظة</p>
          </div>
        </div>
      </header>

      <main className="mx-auto -mt-16 flex max-w-2xl flex-col gap-4 px-4 pb-10">
        {fromLabPage ? null : (
          <section className="rounded-2xl bg-h-ffffff p-4 shadow-sm">
            {hasFeature(access, "doctor_push") ? <PushOptIn kind="order" token={token} labName={info.lab_name} /> : null}
          </section>
        )}
        {/* بطاقة الحالة */}
        <section className="overflow-hidden rounded-2xl bg-h-ffffff shadow-lg">
          <div className="flex items-start justify-between gap-3 p-6 pb-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-h-6e7978">رقم الطلب</p>
              <h1 className="text-4xl font-bold tracking-tight" dir="ltr" style={{ textAlign: "right" }}>
                {code}
              </h1>
              {fromLabPage ? null : (
                <p className="mt-1 truncate text-muted">
                  للدكتور <span className="font-medium text-ink">{info.doctor_name}</span>
                </p>
              )}
            </div>
            {info.kind !== "normal" ? (
              <span className="shrink-0 rounded-full bg-h-fffaeb px-3 py-1 text-[13px] font-medium text-warn">
                {KIND_LABELS[info.kind]}
              </span>
            ) : null}
          </div>

          {info.cancelled ? (
            <div className="mx-6 mb-6 flex items-center gap-3 rounded-xl bg-h-fef3f2 p-4 text-danger">
              <XCircle size={28} />
              <div>
                <p className="font-semibold">الطلب ده اتلغى</p>
                <p className="text-sm">تواصل مع المعمل لو محتاج تفاصيل.</p>
              </div>
            </div>
          ) : (
            <>
              <div
                className={clsx(
                  "mx-6 flex items-center gap-4 rounded-xl p-4",
                  doneTone ? "bg-h-ecfdf3 text-ok" : "bg-h-e6f4f3 text-brand",
                )}
              >
                <span
                  className={clsx(
                    "flex size-14 shrink-0 items-center justify-center rounded-full text-white shadow",
                    doneTone ? "bg-ok" : "bg-brand",
                  )}
                >
                  <StatusIcon size={28} />
                </span>
                <div>
                  <p className="text-xs font-semibold opacity-80">الحالة الحالية</p>
                  <p className="text-2xl font-bold leading-tight">{STATUS_LABELS[status]}</p>
                  <p className="text-sm opacity-90">{STATUS_HINTS[status]}</p>
                </div>
              </div>

              <div className="px-6 pb-6 pt-5">
                <div className="mb-2 flex items-center justify-between text-xs text-muted">
                  <span>تقدم الطلب</span>
                  <span className="font-semibold text-ink">{percent}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-h-f1f3ff">
                  <div
                    className={clsx("h-full rounded-full transition-all duration-700", doneTone ? "bg-ok" : "bg-brand")}
                    style={{ width: `${percent}%` }}
                  />
                </div>

                <ol className="mt-5 grid grid-cols-5 gap-1">
                  {ORDER_STATUSES.map((step, index) => {
                    const done = index < current || (index === current && delivered);
                    const active = index === current && !done;
                    const at = stepTime(step);
                    const Icon = STATUS_ICONS[step];
                    return (
                      <li key={step} className="flex flex-col items-center gap-1.5 text-center">
                        <span
                          className={clsx(
                            "flex items-center justify-center rounded-full transition-all",
                            done && "size-9 bg-h-c3e7e4 text-brand",
                            active && "size-11 bg-brand text-white shadow-md ring-4 ring-brand/15",
                            !done && !active && "size-9 bg-h-f1f3ff text-h-98a2b3",
                          )}
                        >
                          {done ? <Check size={18} /> : <Icon size={active ? 22 : 18} />}
                        </span>
                        <span
                          className={clsx(
                            "text-[13px] leading-tight",
                            active ? "font-bold text-brand" : done ? "font-medium" : "text-h-98a2b3",
                          )}
                        >
                          {STATUS_LABELS[step]}
                        </span>
                        {at && (done || active) ? (
                          <span className="text-[10px] leading-tight text-h-98a2b3">{shortDate(at)}</span>
                        ) : (
                          <span className="text-[10px] leading-tight">&nbsp;</span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            </>
          )}

          <div className="flex items-center gap-3 border-t border-line bg-h-f1f3ff/50 px-6 py-4">
            <span className="flex size-10 items-center justify-center rounded-full bg-h-ffffff text-brand shadow-sm">
              <CalendarDays size={20} />
            </span>
            <div>
              <p className="text-xs font-semibold text-h-6e7978">{dueLabel}</p>
              <p className="font-semibold">{dueValue}</p>
            </div>
          </div>
        </section>

        {/* مخطط الأسنان */}
        <section className="rounded-2xl bg-h-ffffff p-6 shadow">
          <div className="mb-3 flex items-center gap-2">
            <Smile size={20} className="text-brand" />
            <h2 className="text-base font-semibold">الأسنان المطلوبة</h2>
          </div>
          <div className="overflow-x-auto rounded-xl bg-h-f1f3ff/50 p-3">
            <ToothChart initial={info.teeth} selectedFill={shadeColor} />
          </div>
        </section>

        {/* التفاصيل */}
        <section className="rounded-2xl bg-h-ffffff p-6 shadow">
          <h2 className="mb-4 text-base font-semibold">تفاصيل الشغلانة</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="col-span-2 rounded-xl bg-h-f1f3ff p-4">
              <dt className="text-xs font-semibold text-h-6e7978">التركيبة</dt>
              <dd className="mt-1 text-lg font-semibold">{info.procedure}</dd>
            </div>
            <div className="rounded-xl bg-h-f1f3ff p-4">
              <dt className="text-xs font-semibold text-h-6e7978">الأسنان</dt>
              <dd className="mt-1 font-semibold" dir="ltr" style={{ textAlign: "right" }}>
                {formatTeeth(info.teeth)}
              </dd>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-h-f1f3ff p-4">
              {shadeColor ? (
                <span className="size-8 shrink-0 rounded-full border border-black/10 shadow-inner" style={{ background: shadeColor }} />
              ) : (
                <Palette size={20} className="text-brand" />
              )}
              <div>
                <dt className="text-xs font-semibold text-h-6e7978">اللون</dt>
                <dd className="mt-0.5 font-semibold text-brand">{info.shade}</dd>
              </div>
            </div>
            <div className="col-span-2 rounded-xl bg-h-f1f3ff p-4">
              <dt className="text-xs font-semibold text-h-6e7978">تاريخ الاستلام</dt>
              <dd className="mt-1 font-medium">{formatDateAr(info.received_on)}</dd>
            </div>
          </dl>
        </section>

        {waNumber ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-h-ffffff p-5 shadow">
            <div>
              <p className="font-semibold">عندك سؤال؟</p>
              <p className="text-sm text-muted">كلّم {info.lab_name} مباشرة.</p>
            </div>
            <div className="flex gap-2">
              <a
                href={whatsAppLink(waNumber, `بخصوص الطلب ${code}`)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-medium text-white shadow-sm hover:bg-brand-active"
              >
                <MessageCircle size={18} />
                واتساب
              </a>
              <a
                href={`tel:${waNumber}`}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-h-f1f3ff px-5 text-sm font-medium hover:bg-h-c3e7e4"
              >
                <Phone size={18} className="text-brand" />
                اتصال
              </a>
            </div>
          </section>
        ) : null}

        <p className="pt-2 text-center text-xs text-h-98a2b3">الصفحة بتتحدّث لوحدها كل نص دقيقة.</p>
      </main>
    </div>
  );
}

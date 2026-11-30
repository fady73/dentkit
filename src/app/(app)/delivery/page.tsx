import { DateField } from "@/components/date-field";
import Link from "next/link";
import { redirect } from "next/navigation";
import clsx from "clsx";
import { CalendarDays, CheckCircle2, MapPin, PackageOpen, Smile, Tag, Truck } from "lucide-react";
import { Card, buttonClass, inputClass, tdClass, thClass, trClass } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { catalogNames, getCatalog } from "@/lib/queries";
import { addDays, cairoToday, formatDateAr, isValidIsoDate } from "@/lib/domain/dates";
import { formatTeeth } from "@/lib/domain/teeth";
import { orderCode } from "@/lib/types";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

export const metadata = { title: "إذن التسليم | DentKit" };

type Row = {
  id: string;
  number: number;
  procedure_code: string;
  teeth: string[];
  doctor: { name: string; clinic: string | null; delivery_address: string | null } | null;
};

// الصفحة مخفية مؤقتاً. الكود محفوظ، وشيل السطر ده عشان ترجع.
export default function DeliveryPage() {
  redirect("/today");
}

async function DeliveryPageLegacy({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const ctx = await requireSession();
  const { d } = await searchParams;
  const today = cairoToday();
  const tomorrow = addDays(today, 1);
  const date = d && isValidIsoDate(d) ? d : today;
  const mode = date === today ? "today" : date === tomorrow ? "tomorrow" : "other";
  const supabase = await createClient();

  const [{ data }, catalog] = await Promise.all([
    supabase
      .from("orders")
      .select("id, number, procedure_code, teeth, doctor:doctors(name, clinic, delivery_address)")
      .eq("status", "ready")
      .is("cancelled_at", null)
      .eq("due_date", date)
      .order("number"),
    getCatalog(),
  ]);

  const rows = (data ?? []) as unknown as (Omit<Row, "doctor"> & { doctor: Row["doctor"] | Row["doctor"][] })[];
  const names = catalogNames(catalog);
  const doctorOf = (row: (typeof rows)[number]) => (Array.isArray(row.doctor) ? row.doctor[0] : row.doctor);

  const units = rows.reduce((total, row) => total + row.teeth.length, 0);
  const clinics = new Set(rows.map((row) => doctorOf(row)?.clinic || doctorOf(row)?.name || row.id)).size;

  const switcher = [
    { key: "today", label: "اليوم", href: "/delivery" },
    { key: "tomorrow", label: "غداً", href: `/delivery?d=${tomorrow}` },
  ] as const;

  const kpis = [
    { label: "إجمالي الحالات المكتملة", value: rows.length, unit: "حالات", icon: CheckCircle2 },
    { label: "إجمالي الوحدات التاجية والتركيبات", value: units, unit: "وحدات", icon: Smile },
    { label: "العيادات والوجهات المحددة", value: clinics, unit: "عيادات", icon: Truck },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* شريط التحكم */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-xl bg-h-ffffff p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex gap-1 rounded-lg bg-h-e9edff p-1">
            {switcher.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                className={clsx(
                  "flex items-center gap-1.5 rounded px-4 py-1.5 text-sm font-medium transition-all",
                  mode === item.key
                    ? "bg-brand text-white shadow-sm"
                    : "text-h-3e4948 hover:bg-h-ffffff hover:text-ink",
                )}
              >
                {item.key === "today" ? <CalendarDays size={18} /> : null}
                {item.label}
              </Link>
            ))}
            <span
              className={clsx(
                "rounded px-4 py-1.5 text-sm font-medium",
                mode === "other" ? "bg-brand text-white shadow-sm" : "text-h-3e4948",
              )}
            >
              تاريخ آخر
            </span>
          </div>

          <form method="get" className="flex items-center gap-2">
            <DateField name="d" defaultValue={date} className="w-44" />
            <button className={buttonClass("secondary")}>عرض</button>
          </form>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-h-c3e7e4 px-3 py-1 text-xs font-medium text-h-486867">
            <span className="size-2 animate-pulse rounded-full bg-brand" />
            {rows.length ? `${formatCount(rows.length, NOUNS.order)} جاهز للتسليم` : "مفيش طلبات مجدولة"}
          </span>
        </div>

        {rows.length ? <PrintButton label="طباعة إذن التسليم" variant="primary" /> : null}
      </div>

      {rows.length ? (
        <>
          {/* مؤشرات */}
          <div className="no-print grid grid-cols-1 gap-4 md:grid-cols-3">
            {kpis.map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div key={kpi.label} className="flex items-center justify-between rounded-xl bg-h-ffffff p-4 shadow-sm">
                  <div>
                    <p className="mb-1 text-[11px] font-semibold text-h-6e7978">{kpi.label}</p>
                    <p className="text-3xl font-semibold">
                      {kpi.value} <span className="text-[13px] font-normal text-h-446463">{kpi.unit}</span>
                    </p>
                  </div>
                  <span className="flex size-12 items-center justify-center rounded-xl bg-h-c3e7e4/60 text-brand">
                    <Icon size={26} />
                  </span>
                </div>
              );
            })}
          </div>

          {/* بيان التسليم */}
          <Card className="print-plain overflow-hidden border-transparent">
            <div className="flex flex-wrap items-center justify-between gap-4 bg-h-f1f3ff/70 p-6">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-lg bg-brand text-lg font-bold text-white">
                  {ctx.lab.name.trim().charAt(0) || "م"}
                </span>
                <div>
                  <h2 className="text-xl font-bold">{ctx.lab.name}</h2>
                  <p className="text-[13px] text-h-446463">بيان تسليم الأعمال والتركيبات اليومية</p>
                </div>
              </div>
              <div className="text-[13px] text-h-6e7978">
                {ctx.fullName ? (
                  <div>
                    المسؤول: <span className="font-medium text-ink">{ctx.fullName}</span>
                  </div>
                ) : null}
                <div>
                  التاريخ: <span className="font-medium text-ink">{formatDateAr(date)}</span>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="table-cards w-full border-collapse">
                <thead>
                  <tr>
                    <th className={thClass}>رقم الطلب</th>
                    <th className={thClass}>الدكتور</th>
                    <th className={thClass}>العيادة</th>
                    <th className={thClass}>العنوان</th>
                    <th className={thClass}>التركيبة</th>
                    <th className={`${thClass} text-center`}>الأسنان</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const doctor = doctorOf(row);
                    return (
                      <tr key={row.id} className={trClass}>
                        <td className={tdClass}>
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-h-c3e7e4/40 px-2.5 py-1 font-semibold text-brand">
                            <Tag size={14} />
                            <span dir="ltr">{orderCode(row.number)}</span>
                          </span>
                        </td>
                        <td className={`${tdClass} font-medium`}>{doctor?.name ?? "—"}</td>
                        <td className={tdClass}>{doctor?.clinic ?? "—"}</td>
                        <td className={`${tdClass} text-h-446463`}>
                          {doctor?.delivery_address ? (
                            <span className="flex items-center gap-1.5">
                              <MapPin size={16} className="shrink-0 text-h-98a2b3" />
                              {doctor.delivery_address}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className={tdClass}>
                          <span className="inline-flex items-center rounded-full bg-h-e9edff px-2.5 py-0.5 text-xs font-medium text-h-3e4948">
                            {names[row.procedure_code] ?? row.procedure_code}
                          </span>
                        </td>
                        <td className={`${tdClass} text-center`}>
                          <span className="inline-flex min-w-8 items-center justify-center rounded bg-h-dbe2f9 px-2 py-0.5 text-[11px] font-semibold text-brand">
                            {formatTeeth(row.teeth)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-8 bg-h-f1f3ff/30 p-8">
              <div className="max-w-md">
                <h4 className="mb-1 text-base font-semibold">تعليمات المندوب والاستلام</h4>
                <p className="text-[13px] leading-relaxed text-h-446463">
                  يُرجى التأكد من مطابقة الأعمال مع اسم العيادة وتوقيع الطبيب أو مساعد العيادة فور الاستلام، وإعادة الإذن
                  الموقع للمعمل للأرشفة.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-12">
                <div className="flex min-w-[220px] flex-col gap-2">
                  <span className="text-sm font-medium text-h-446463">مسؤول التسليم (المعمل):</span>
                  <span className="font-semibold">{ctx.fullName ? `${ctx.fullName} — ${ctx.lab.name}` : ctx.lab.name}</span>
                </div>
                <div className="flex min-w-[280px] flex-col gap-2">
                  <div className="font-semibold">
                    توقيع المستلم: <span className="tracking-widest text-h-98a2b3">.......................................</span>
                  </div>
                  <div className="mt-2 font-semibold">
                    التاريخ: <span className="font-normal text-h-446463">{formatDateAr(date)}</span>
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </>
      ) : (
        <div className="no-print flex flex-col items-center justify-center rounded-xl bg-h-ffffff px-4 py-20 text-center shadow-sm">
          <span className="mb-4 flex size-20 items-center justify-center rounded-full bg-h-e9edff text-h-6e7978">
            <PackageOpen size={40} />
          </span>
          <h3 className="mb-2 text-xl font-bold">لا تسليمات في هذا اليوم</h3>
          <p className="mb-6 max-w-sm text-h-446463">
            مفيش طلبات بحالة «جاهز» ميعاد تسليمها في {formatDateAr(date)}. تقدر تختار تاريخ تاني أو تراجع الطلبات اللي
            لسه قيد التصنيع.
          </p>
          <div className="flex items-center gap-3">
            {mode !== "today" ? (
              <Link href="/delivery" className={buttonClass("primary")}>
                العودة لتسليمات اليوم
              </Link>
            ) : null}
            <Link href="/orders?status=manufacture" className={buttonClass("secondary")}>
              الطلبات قيد التصنيع
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

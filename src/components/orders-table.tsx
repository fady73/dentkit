import Link from "next/link";
import clsx from "clsx";
import { OrderStatusBadge, Pill, tdClass, thClass } from "@/components/ui";
import { formatEGP } from "@/lib/domain/billing";
import { formatDateTimeAr } from "@/lib/domain/dates";
import { deliveryLabel } from "@/lib/domain/delivery";
import { isLate, type OrderStatus } from "@/lib/domain/status";
import { formatTeeth } from "@/lib/domain/teeth";
import { orderCode } from "@/lib/types";
import { LAB_PAGE_ORIGIN_LABEL } from "@/lib/lab-page-orders";

export type OrderListRow = {
  id: string;
  number: number;
  patient_name: string;
  procedure_code: string;
  teeth: string[];
  shade: string;
  /** وقت إنشاء الطلب */
  created_at?: string;
  due_date: string;
  /** يوم التسليم الفعلي (بيتملى لما الحالة تبقى اتسلم) */
  delivered_on?: string | null;
  status: OrderStatus;
  cancelled_at: string | null;
  /** طلب الدكتور لسه المعمل ما أكّدوش */
  awaiting_lab?: boolean;
  /** نزل أوتوماتيك من طلب على صفحة المعمل العامة */
  from_lab_page?: boolean;
  price?: number | null;
  /** المدفوع على الطلب (بعد توزيع الدفعات). موجود لصاحب المعمل بس. */
  paid?: number;
  doctor: { name: string } | { name: string }[] | null;
};

function LabPageBadge() {
  return <span className="text-[11px] font-medium text-brand">{LAB_PAGE_ORIGIN_LABEL}</span>;
}

// حالة الدفع بتتحسب بنفس قاعدة التوزيع في كل الصفحات
export function PaymentBadge({ price, paid, cancelled }: { price: number; paid: number; cancelled?: boolean }) {
  if (cancelled) return <span className="text-muted">—</span>;
  if (price <= 0) return <Pill tone="gray">السعر غير محدد</Pill>;
  if (paid >= price) return <Pill tone="green">مدفوع</Pill>;
  if (paid > 0) return <Pill tone="amber">دفع {formatEGP(paid)} · باقي {formatEGP(price - paid)}</Pill>;
  return <Pill tone="red">غير مدفوع</Pill>;
}

export function OrdersTable({
  rows,
  names,
  showPrice,
  showDoctor = true,
  today,
}: {
  rows: OrderListRow[];
  names: Record<string, string>;
  showPrice: boolean;
  showDoctor?: boolean;
  today: string;
}) {
  const th = thClass;
  const items = rows.map((row) => {
    const doctor = Array.isArray(row.doctor) ? row.doctor[0] : row.doctor;
    const cancelled = Boolean(row.cancelled_at);
    const late = isLate({ dueDate: row.due_date, status: row.status, cancelled, today, awaitingLab: row.awaiting_lab });
    const delivery = deliveryLabel({ status: row.status, dueDate: row.due_date, deliveredOn: row.delivered_on, today });
    return { row, doctor, cancelled, late, delivery };
  });

  return (
    <>
      {/* موبايل: كارت لكل طلب بدل جدول عريض */}
      <ul className="divide-y divide-line md:hidden">
        {items.map(({ row, doctor, cancelled, late, delivery }) => (
          <li
            key={row.id}
            className={clsx(
              "relative px-4 py-3.5 transition-colors hover:bg-h-f1f3ff/70",
              !cancelled && late && "bg-h-fef3f2/80",
              !cancelled && !late && row.status === "ready" && "bg-h-ecfdf3/70",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/orders/${row.id}`} className="font-semibold text-brand after:absolute after:inset-0">
                  {orderCode(row.number)}
                </Link>
                <p className="mt-0.5 truncate text-sm text-ink">
                  {row.patient_name}
                  {showDoctor && doctor?.name ? ` · ${doctor.name}` : ""}
                </p>
              </div>
              <span className="inline-flex flex-col items-end gap-1">
                <OrderStatusBadge status={row.status} late={late} cancelled={cancelled} />
                {row.awaiting_lab ? <span className="text-[11px] font-medium text-warn">طلب من الدكتور</span> : null}
                {row.from_lab_page ? <LabPageBadge /> : null}
              </span>
            </div>
            <p className="mt-1.5 text-[13px] text-muted">
              {names[row.procedure_code] ?? row.procedure_code} · <span dir="ltr">{formatTeeth(row.teeth)}</span> · لون{" "}
              {row.shade}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className={clsx("text-muted", late && "font-medium text-danger")}>
                {delivery.delivered ? delivery.text : `تسليم: ${delivery.text}`}
              </span>
              {showPrice ? (
                <span className="flex items-center gap-2">
                  <span className="font-medium text-ink">{formatEGP(Number(row.price ?? 0))}</span>
                  <PaymentBadge price={Number(row.price ?? 0)} paid={row.paid ?? 0} cancelled={cancelled} />
                </span>
              ) : null}
            </div>
            {row.created_at ? (
              <p className="mt-1 text-[12px] text-muted">اتسجل {formatDateTimeAr(row.created_at)}</p>
            ) : null}
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>رقم الطلب</th>
              {showDoctor ? <th className={th}>الدكتور</th> : null}
              <th className={th}>المريض</th>
              <th className={th}>التركيبة</th>
              <th className={th}>الأسنان</th>
              <th className={th}>اللون</th>
              <th className={th}>تاريخ الإنشاء</th>
              <th className={th}>التسليم</th>
              <th className={th}>الحالة</th>
              {showPrice ? <th className={th}>السعر</th> : null}
              {showPrice ? <th className={th}>الدفع</th> : null}
            </tr>
          </thead>
          <tbody>
            {items.map(({ row, doctor, cancelled, late, delivery }) => (
              <tr
                key={row.id}
                className={clsx(
                  "relative transition-colors hover:bg-h-f1f3ff/70",
                  !cancelled && late
                    ? "bg-h-fef3f2/80"
                    : !cancelled && row.status === "ready"
                      ? "bg-h-ecfdf3/70"
                      : "even:bg-h-f1f3ff/30",
                )}
              >
                <td className={`${tdClass} font-medium`}>
                  <Link href={`/orders/${row.id}`} className="text-brand after:absolute after:inset-0">
                    {orderCode(row.number)}
                  </Link>
                </td>
                {showDoctor ? <td className={tdClass}>{doctor?.name ?? "—"}</td> : null}
                <td className={tdClass}>{row.patient_name}</td>
                <td className={tdClass}>{names[row.procedure_code] ?? row.procedure_code}</td>
                <td className={`${tdClass} text-[11px] font-semibold text-h-3e4948`}>{formatTeeth(row.teeth)}</td>
                <td className={tdClass}>{row.shade}</td>
                <td className={`${tdClass} whitespace-nowrap text-muted`}>
                  {row.created_at ? formatDateTimeAr(row.created_at) : "—"}
                </td>
                <td className={clsx(tdClass, late && "font-medium text-danger", delivery.delivered && "text-muted")}>{delivery.text}</td>
                <td className={tdClass}>
                  <span className="inline-flex flex-col items-end gap-1">
                <OrderStatusBadge status={row.status} late={late} cancelled={cancelled} />
                {row.awaiting_lab ? <span className="text-[11px] font-medium text-warn">طلب من الدكتور</span> : null}
                {row.from_lab_page ? <LabPageBadge /> : null}
              </span>
                </td>
                {showPrice ? <td className={tdClass}>{formatEGP(Number(row.price ?? 0))}</td> : null}
                {showPrice ? (
                  <td className={tdClass}>
                    <PaymentBadge price={Number(row.price ?? 0)} paid={row.paid ?? 0} cancelled={cancelled} />
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

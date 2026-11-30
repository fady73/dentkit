"use client";

import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { InvoiceDialog, type DoctorOrderRow } from "@/components/order-invoice-dialog";
import { PaymentBadge } from "@/components/orders-table";
import { OrderStatusBadge, buttonClass, tdClass, thClass } from "@/components/ui";
import { formatEGP } from "@/lib/domain/billing";
import { deliveryLabel } from "@/lib/domain/delivery";
import { isLate } from "@/lib/domain/status";
import { formatTeeth } from "@/lib/domain/teeth";
import { orderCode } from "@/lib/types";

export type { DoctorOrderRow };

// جدول طلبات الدكتور. زرار "دفع" بيفتح فاتورة الطلب في موديل، ومنها بنسجل الدفع.
export function DoctorOrdersList({
  rows,
  names,
  showPrice,
  today,
}: {
  rows: DoctorOrderRow[];
  names: Record<string, string>;
  showPrice: boolean;
  today: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const selected = rows.find((row) => row.id === openId) ?? null;

  return (
    <>
      <div className="overflow-x-auto">
        <table className="table-cards w-full border-collapse">
          <thead>
            <tr>
              <th className={thClass}>رقم الطلب</th>
              <th className={thClass}>المريض</th>
              <th className={thClass}>التركيبة</th>
              <th className={thClass}>الأسنان</th>
              <th className={thClass}>اللون</th>
              <th className={thClass}>التسليم</th>
              <th className={thClass}>الحالة</th>
              {showPrice ? <th className={thClass}>السعر</th> : null}
              {showPrice ? <th className={thClass}>الدفع</th> : null}
              {showPrice ? <th className={thClass}></th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const cancelled = Boolean(row.cancelled_at);
              const late = isLate({ dueDate: row.due_date, status: row.status, cancelled, today });
              const price = Number(row.price ?? 0);
              const remaining = Math.max(price - row.paid, 0);
              return (
                <tr key={row.id} className="transition-colors even:bg-h-f1f3ff/30 hover:bg-h-f1f3ff/70">
                  <td className={`${tdClass} font-medium`}>
                    <Link href={`/orders/${row.id}`} className="text-brand hover:underline">
                      {orderCode(row.number)}
                    </Link>
                  </td>
                  <td className={tdClass}>{row.patient_name}</td>
                  <td className={tdClass}>{names[row.procedure_code] ?? row.procedure_code}</td>
                  <td className={`${tdClass} text-[11px] font-semibold text-h-3e4948`}>{formatTeeth(row.teeth)}</td>
                  <td className={tdClass}>{row.shade}</td>
                  <td className={clsx(tdClass, late && "font-medium text-danger", row.status === "delivered" && "text-muted")}>
                    {deliveryLabel({ status: row.status, dueDate: row.due_date, deliveredOn: row.delivered_on, today }).text}
                  </td>
                  <td className={tdClass}>
                    <OrderStatusBadge status={row.status} late={late} cancelled={cancelled} />
                  </td>
                  {showPrice ? <td className={tdClass}>{formatEGP(price)}</td> : null}
                  {showPrice ? (
                    <td className={tdClass}>
                      <PaymentBadge price={price} paid={row.paid} cancelled={cancelled} />
                    </td>
                  ) : null}
                  {showPrice ? (
                    <td className={tdClass}>
                      <button
                        type="button"
                        onClick={() => setOpenId(row.id)}
                        className={buttonClass(remaining > 0 && !cancelled ? "primary" : "secondary", "sm")}
                      >
                        {remaining > 0 && !cancelled ? "دفع" : "الفاتورة"}
                      </button>
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selected ? (
        <InvoiceDialog
          key={`${selected.id}-${selected.paid}`}
          order={selected}
          names={names}
          showPrice={showPrice}
          today={today}
          onClose={() => setOpenId(null)}
        />
      ) : null}
    </>
  );
}

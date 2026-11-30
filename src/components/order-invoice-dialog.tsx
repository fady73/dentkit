"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { X } from "lucide-react";
import type { OrderListRow } from "@/components/orders-table";
import { SubmitForm } from "@/components/submit-form";
import { OrderStatusBadge, buttonClass, inputClass } from "@/components/ui";
import { recordOrderPayment } from "@/app/(app)/orders/payment-actions";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/domain/catalog";
import { formatEGP } from "@/lib/domain/billing";
import { formatRelativeDay } from "@/lib/domain/dates";
import { isLate } from "@/lib/domain/status";
import { formatTeeth } from "@/lib/domain/teeth";
import { orderCode } from "@/lib/types";

export type DoctorOrderRow = OrderListRow & { paid: number };

// زرار "دفع" + فاتورة الطلب في موديل. بنستخدمه في صفحة الطلب.
export function OrderPayButton({
  order,
  names,
  today,
}: {
  order: DoctorOrderRow;
  names: Record<string, string>;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const remaining = Math.max(Number(order.price ?? 0) - order.paid, 0);
  const canPay = !order.cancelled_at && remaining > 0;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass(canPay ? "primary" : "secondary", "sm")}>
        {canPay ? "دفع" : "الفاتورة"}
      </button>
      {open ? (
        <InvoiceDialog
          key={`${order.id}-${order.paid}`}
          order={order}
          names={names}
          showPrice
          today={today}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

export function InvoiceDialog({
  order,
  names,
  showPrice,
  today,
  onClose,
}: {
  order: DoctorOrderRow;
  names: Record<string, string>;
  showPrice: boolean;
  today: string;
  onClose: () => void;
}) {
  const amountRef = useRef<HTMLInputElement>(null);
  const price = Number(order.price ?? 0);
  const remaining = Math.max(price - order.paid, 0);
  const cancelled = Boolean(order.cancelled_at);
  const late = isLate({ dueDate: order.due_date, status: order.status, cancelled, today });
  const canPay = showPrice && !cancelled && remaining > 0;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-h-ffffff p-6 shadow-2xl sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-h-6e7978">فاتورة الطلب</span>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold" dir="ltr">
                {orderCode(order.number)}
              </h2>
              <OrderStatusBadge status={order.status} late={late} cancelled={cancelled} />
            </div>
            <p className="text-[13px] text-muted">
              {order.patient_name} · {names[order.procedure_code] ?? order.procedure_code}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="rounded-full p-1.5 text-h-667085 hover:bg-h-f2f4f7">
            <X className="size-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 text-[13px]">
          <Detail label="الأسنان" value={formatTeeth(order.teeth)} />
          <Detail label="اللون" value={order.shade} />
          <Detail label="التسليم" value={formatRelativeDay(order.due_date, today)} danger={late} />
        </div>

        {showPrice ? (
          <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl bg-h-f8f9fc p-4 text-center">
            <Money label="السعر" value={formatEGP(price)} />
            <Money label="اتدفع" value={formatEGP(order.paid)} tone="text-ok" />
            <Money label="المتبقي" value={formatEGP(remaining)} tone={remaining > 0 ? "text-danger" : "text-ok"} />
          </div>
        ) : null}

        {canPay ? (
          <div className="mt-5 border-t border-line pt-5">
            <h3 className="text-sm font-semibold">سجّل دفعة على الطلب</h3>
            <SubmitForm action={recordOrderPayment} submitLabel="سجّل الدفعة" variant="primary">
              <input type="hidden" name="order_id" value={order.id} />
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium text-ink">المبلغ</span>
                  <input
                    ref={amountRef}
                    name="amount"
                    defaultValue={String(remaining)}
                    inputMode="decimal"
                    dir="ltr"
                    className={inputClass}
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium text-ink">طريقة الدفع</span>
                  <select name="method" defaultValue="cash" className={inputClass}>
                    {PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {PAYMENT_METHOD_LABELS[method]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (amountRef.current) amountRef.current.value = String(remaining);
                  }}
                  className={buttonClass("secondary", "sm")}
                >
                  دفع كامل المتبقي ({formatEGP(remaining)})
                </button>
              </div>
              <input name="note" dir="auto" placeholder="ملاحظة (اختياري)" className={clsx(inputClass, "mt-3")} />
            </SubmitForm>
          </div>
        ) : null}

        <div className="mt-6 flex justify-end">
          <Link href={`/orders/${order.id}`} className={buttonClass("secondary")}>
            افتح الطلب كامل
          </Link>
        </div>
      </div>
    </div>
  );
}

function Detail({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg bg-h-f8f9fc p-3">
      <span className="text-[12px] text-muted">{label}</span>
      <span className={clsx("font-medium", danger ? "text-danger" : "text-ink")}>{value}</span>
    </div>
  );
}

function Money({ label, value, tone = "text-ink" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[12px] text-muted">{label}</span>
      <span className={clsx("text-sm font-semibold", tone)}>{value}</span>
    </div>
  );
}

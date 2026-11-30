import { DateField } from "@/components/date-field";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Wallet } from "lucide-react";
import clsx from "clsx";
import { Card, EmptyState, Field, buttonClass, inputClass, tdClass, thClass, trClass } from "@/components/ui";
import { FinanceTabs } from "@/components/finance-tabs";
import { SubmitForm } from "@/components/submit-form";
import { requireMoney } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { EMPTY_MONTH, getMonthLedger } from "@/lib/accounts";
import { loadDoctorBalances } from "@/lib/balances";
import { formatBalance } from "@/lib/domain/balance";
import { formatEGP, sum } from "@/lib/domain/billing";
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type PaymentMethod } from "@/lib/domain/catalog";
import { addMonths, cairoToday, isValidMonthKey, monthKeyOf, monthLabel } from "@/lib/domain/dates";
import { recordPayment } from "./actions";
import { PaymentOrderFields } from "@/components/payment-order-fields";
import { loadPayableOrders } from "@/lib/order-payments";

export const metadata = { title: "الحسابات | DentKit" };

// الحروف الأولى من اسم الدكتور بدون "د."
function initialsOf(name: string) {
  const words = name.replace(/^د\.?\s*/, "").trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((word) => word[0]).join(".") || "د";
}

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string; pay?: string }>;
}) {
  const ctx = await requireMoney();
  const { m, pay } = await searchParams;
  const month = m && isValidMonthKey(m) ? m : monthKeyOf(cairoToday());
  const today = cairoToday();
  const supabase = await createClient();

  const [{ data: doctors }, ledger, balances] = await Promise.all([
    supabase.from("doctors").select("id, name, clinic").order("name"),
    getMonthLedger(supabase, month),
    loadDoctorBalances(supabase, { labId: ctx.lab.id }),
  ]);

  const rows = (doctors ?? []).map((doctor) => ({
    doctor,
    month: ledger[doctor.id] ?? EMPTY_MONTH,
    balance: balances.get(doctor.id)?.balance ?? 0,
  }));
  const totals = {
    balance: sum(rows.map((row) => row.balance)),
    delivered: rows.reduce((total, row) => total + row.month.deliveredCount, 0),
    billed: sum(rows.map((row) => row.month.billed)),
    paid: sum(rows.map((row) => row.month.paid)),
    remaining: sum(rows.map((row) => row.month.remaining)),
  };

  const paying = pay ? rows.find((row) => row.doctor.id === pay) : undefined;
  const closeHref = `/accounts?m=${month}`;
  const payableOrders = paying ? await loadPayableOrders(supabase, paying.doctor.id) : [];

  return (
    <>
      <FinanceTabs active="monthly" />
      <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-lg bg-h-e9edff text-brand">
            <Wallet size={24} />
          </span>
          <div>
            <h1 className="text-2xl font-semibold">الحسابات</h1>
            <p className="text-[13px] text-muted">البيانات المالية الشهرية للأطباء والعيادات المتعاملة</p>
          </div>
        </div>
        <div className="flex items-center rounded-lg border border-line bg-h-ffffff p-1 shadow-sm">
          <Link
            href={`/accounts?m=${addMonths(month, -1)}`}
            aria-label="الشهر السابق"
            title="الشهر السابق"
            className="flex size-8 items-center justify-center rounded text-muted hover:bg-h-f1f3ff hover:text-brand"
          >
            <ChevronRight size={20} />
          </Link>
          <span className="flex min-w-36 select-none items-center justify-center gap-2 px-4 py-1 text-sm font-semibold">
            <CalendarDays size={18} className="text-brand" />
            {monthLabel(month)}
          </span>
          <Link
            href={`/accounts?m=${addMonths(month, 1)}`}
            aria-label="الشهر التالي"
            title="الشهر التالي"
            className="flex size-8 items-center justify-center rounded text-muted hover:bg-h-f1f3ff hover:text-brand"
          >
            <ChevronLeft size={20} />
          </Link>
        </div>
      </div>

      <Card className="overflow-hidden">
        {rows.length ? (
          <div className="overflow-x-auto">
          <table className="table-cards w-full border-collapse">
            <thead>
              <tr>
                <th className={thClass}>الدكتور</th>
                <th className={thClass}>طلبات اتسلمت</th>
                <th className={thClass}>قيمة الشهر</th>
                <th className={thClass}>المدفوع</th>
                <th className={thClass}>باقي الشهر</th>
                <th className={thClass}>الرصيد الكلي</th>
                <th className={thClass} />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ doctor, month: data, balance }) => (
                <tr key={doctor.id} className={`${trClass} relative`}>
                  <td className={tdClass}>
                    <div className="flex items-center gap-3">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-h-e9edff text-xs font-bold text-brand">
                        {initialsOf(doctor.name)}
                      </span>
                      <div className="flex flex-col">
                        <Link
                          href={`/accounts/${doctor.id}?m=${month}`}
                          className="font-medium after:absolute after:inset-0 hover:text-brand"
                        >
                          {doctor.name}
                        </Link>
                        {doctor.clinic ? <span className="text-[13px] text-muted">{doctor.clinic}</span> : null}
                      </div>
                    </div>
                  </td>
                  <td className={tdClass}>
                    <span className="inline-flex items-center rounded-full bg-h-e9edff px-2.5 py-0.5 text-xs font-medium text-h-3e4948">
                      {data.deliveredCount} {data.deliveredCount === 1 ? "طلب" : "طلبات"}
                    </span>
                  </td>
                  <td className={`${tdClass} font-medium`}>{formatEGP(data.billed)}</td>
                  <td className={`${tdClass} text-h-446463`}>{formatEGP(data.paid)}</td>
                  <td className={clsx(tdClass, data.remaining > 0 ? "font-semibold" : "text-muted")}>
                    {formatEGP(data.remaining)}
                  </td>
                  <td className={clsx(tdClass, "font-semibold", formatBalance(balance).textClass)}>{formatBalance(balance).text}</td>
                  <td className={tdClass}>
                    <Link
                      href={`/accounts?m=${month}&pay=${doctor.id}`}
                      className={clsx(buttonClass("secondary", "sm"), "relative z-10")}
                    >
                      دفعة
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line bg-h-f1f3ff font-semibold">
                <td className={`${tdClass} text-base`}>الإجمالي</td>
                <td className={tdClass}>
                  <span className="inline-flex items-center rounded bg-h-dbe2f9 px-2.5 py-0.5 text-xs">
                    {totals.delivered} {totals.delivered === 1 ? "طلب" : "طلبات"}
                  </span>
                </td>
                <td className={`${tdClass} text-base text-brand`}>{formatEGP(totals.billed)}</td>
                <td className={`${tdClass} text-base text-h-446463`}>{formatEGP(totals.paid)}</td>
                <td className={`${tdClass} text-base`}>{formatEGP(totals.remaining)}</td>
                <td className={`${tdClass} text-base ${formatBalance(totals.balance).textClass}`}>{formatBalance(totals.balance).text}</td>
                <td className={tdClass} />
              </tr>
            </tfoot>
          </table>
          </div>
        ) : (
          <EmptyState title="مفيش أطباء لسه." action={{ href: "/doctors/new", label: "دكتور جديد" }} />
        )}
      </Card>

      {paying ? (
        <div className="no-print fixed inset-0 z-40 flex">
          <Link href={closeHref} aria-label="إغلاق" className="flex-1 bg-black/40" />
          <aside className="flex w-[92vw] max-w-[420px] flex-col overflow-y-auto bg-h-ffffff p-5 shadow-xl sm:p-6">
            <h2 className="text-xl font-semibold">تسجيل دفعة</h2>
            <p className="mb-5 mt-1 text-muted">
              {paying.doctor.name} — {formatBalance(paying.balance).text}
            </p>
            <SubmitForm
              action={recordPayment}
              submitLabel="حفظ"
              className="space-y-5"
              footerExtra={
                <Link href={closeHref} className={buttonClass("secondary")}>
                  إلغاء
                </Link>
              }
            >
              <input type="hidden" name="doctor_id" value={paying.doctor.id} />
              <input type="hidden" name="month" value={month} />
              <input type="hidden" name="back" value="list" />
              <PaymentOrderFields orders={payableOrders} />
              <Field label="التاريخ">
                <DateField name="paid_on" defaultValue={today} required />
              </Field>
              <Field label="الطريقة">
                <select name="method" className={inputClass} defaultValue="cash">
                  {PAYMENT_METHODS.map((method: PaymentMethod) => (
                    <option key={method} value={method}>
                      {PAYMENT_METHOD_LABELS[method]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="ملاحظة">
                <input name="note" dir="auto" className={inputClass} />
              </Field>
              <label className="flex items-start gap-2 text-sm text-muted">
                <input type="checkbox" name="confirm_over" className="mt-0.5 size-4 accent-brand" />
                متابعة رغم إن المبلغ أكبر من الباقي
              </label>
            </SubmitForm>
          </aside>
        </div>
      ) : null}
    </>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { Receipt } from "lucide-react";
import { FileDrop } from "@/components/file-drop";
import { PayButtons } from "@/components/pay-buttons";
import { PrintButton } from "@/components/print-button";
import { SubmitForm } from "@/components/submit-form";
import { submitPaymentClaim } from "../actions";
import { createClient } from "@/lib/supabase/server";
import { ClaimAmountField } from "@/components/claim-amount-field";
import { amountDue, formatBalance } from "@/lib/domain/balance";
import { formatEGP, invoiceNumber, round2 } from "@/lib/domain/billing";
import { addMonths, cairoToday, formatDateAr, formatDateTimeAr, monthKeyOf, monthLabel, monthNumbers } from "@/lib/domain/dates";
import { paymentMethodName } from "@/lib/domain/catalog";
import { ClaimMethodFields } from "@/components/claim-method-fields";
import { computeReceivable } from "@/lib/domain/receivables";
import { resolveDoctorLink } from "@/lib/doctor-link";
import { orderCode } from "@/lib/types";

type PortalClaim = {
  amount: number;
  method: string;
  method_label: string | null;
  reference: string | null;
  transferred_on: string | null;
  status: string;
  reject_reason: string | null;
  created_at: string;
};

const CLAIM_TEXT: Record<string, { label: string; className: string }> = {
  pending: { label: "قيد المراجعة", className: "text-warn" },
  confirmed: { label: "اتأكد ✓", className: "text-ok" },
  rejected: { label: "اترفض", className: "text-danger" },
};

type Portal = {
  month: string;
  doctor: { name: string; number: number | null };
  month_orders: { number: number; patient: string; procedure: string; delivered_on: string; price: number }[];
  month_payments: { amount: number; paid_on: string; method: string }[];
  all_orders: { price: number; delivered_on: string }[];
  all_payments: { amount: number; paid_on: string }[];
};

export default async function DoctorAccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ m?: string }>;
}) {
  const { token } = await params;
  const { m } = await searchParams;
  const doctor = await resolveDoctorLink(token);
  if (!doctor) notFound();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_doctor_portal", { p_token: token, p_month: m ?? null });
  if (error) throw new Error("تعذر تحميل الحساب");
  if (!data) notFound();
  const info = data as Portal;
  const month = info.month;

  // الإيصالات اللي الدكتور بعتها وحالتها (من غير أي مسارات ملفات)
  const { data: payInfo } = await supabase.rpc("get_doctor_pay_info", { p_token: token });
  const claims = ((payInfo as { claims?: PortalClaim[] } | null)?.claims ?? []) as PortalClaim[];
  const monthStart = `${month}-01`;
  const currentMonth = monthKeyOf(cairoToday());
  const receivable = computeReceivable({
    orders: info.all_orders.map((order) => ({ price: Number(order.price), deliveredOn: order.delivered_on })),
    payments: info.all_payments.map((payment) => ({ amount: Number(payment.amount), paidOn: payment.paid_on })),
    currentMonth,
  });
  const previousBalance = round2(
    info.all_orders.filter((order) => order.delivered_on < monthStart).reduce((total, order) => total + Number(order.price), 0) -
      info.all_payments.filter((payment) => payment.paid_on < monthStart).reduce((total, payment) => total + Number(payment.amount), 0),
  );
  const monthBilled = round2(info.month_orders.reduce((total, order) => total + Number(order.price), 0));
  const monthPaid = round2(info.month_payments.reduce((total, payment) => total + Number(payment.amount), 0));
  const closing = round2(previousBalance + monthBilled - monthPaid);
  const closingView = formatBalance(closing, "doctor");
  const previousView = formatBalance(previousBalance, "doctor");
  const balanceView = formatBalance(receivable.balance, "doctor");
  // المستحق الحالي بيتحسب هنا على السيرفر من كل الطلبات والدفعات، والسيرفر بيتحقق منه تاني وقت إرسال الإيصال
  const due = amountDue(receivable.balance);
  const { year, month: monthNumber } = monthNumbers(month);
  const invoiceNo = info.doctor.number ? invoiceNumber(year, monthNumber, info.doctor.number) : null;

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl bg-h-ffffff p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <Link href={`/d/${token}/account?m=${addMonths(month, -1)}`} className="text-sm text-brand">
            الشهر اللي قبله
          </Link>
          <p className="font-semibold">{monthLabel(month)}</p>
          {month < currentMonth ? (
            <Link href={`/d/${token}/account?m=${addMonths(month, 1)}`} className="text-sm text-brand">
              الشهر اللي بعده
            </Link>
          ) : (
            <span />
          )}
        </div>
        <p className="mt-4 text-xs text-muted">{invoiceNo ?? "فاتورة الشهر"}</p>
        <p className={`mt-1 text-3xl font-semibold ${closingView.textClass}`}>
          {closingView.kind === "settled" ? closingView.label : formatEGP(closingView.amount)}
        </p>
        <p className="mt-1 text-sm text-muted">
          {closingView.kind === "owes"
            ? "الباقي في آخر الشهر"
            : closingView.kind === "credit"
              ? "ليك رصيد عند المعمل، بيتخصم من الطلبات الجاية"
              : "مفيش باقي على الشهر ده"}
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          {previousView.kind !== "settled" ? (
            <div className="col-span-2">
              <dt className="text-muted">{previousView.kind === "credit" ? "رصيد سابق لك" : "رصيد سابق عليك"}</dt>
              <dd className={`font-semibold ${previousView.textClass}`}>{formatEGP(previousView.amount)}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-muted">شغل الشهر</dt>
            <dd className="font-semibold">{formatEGP(monthBilled)}</dd>
          </div>
          <div>
            <dt className="text-muted">المدفوع</dt>
            <dd className="font-semibold">{formatEGP(monthPaid)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-[13px] text-muted">
          حسابك الإجمالي: <span className={`font-semibold ${balanceView.textClass}`}>{balanceView.text}</span>
        </p>
        <div className="no-print mt-4 flex flex-col gap-2">
          <PrintButton label="تحميل PDF" />
          {doctor.paymentMethods.length && doctor.paymentInstructions ? (
            <p className="whitespace-pre-line rounded-xl bg-h-f1f3ff px-4 py-3 text-[13px] leading-6 text-ink" dir="auto">
              {doctor.paymentInstructions}
            </p>
          ) : null}
          <PayButtons methods={doctor.paymentMethods} />
          {doctor.paymentMethods.length ? (
            <a
              href="#receipt"
              className="flex items-center justify-center gap-2 rounded-xl border border-brand px-4 py-3 text-sm font-semibold text-brand"
            >
              <Receipt size={18} />
              حوّلت؟ ابعت صورة الإيصال
            </a>
          ) : null}
        </div>
      </section>

      {/* قسم الدفع بيظهر بس لو المعمل مفعّل طرق دفع (أو فيه إيصالات قديمة تتعرض) */}
      {doctor.paymentMethods.length || claims.length ? (
      <section id="receipt" className="no-print scroll-mt-4 rounded-2xl bg-h-ffffff p-4 shadow-sm">
        {doctor.paymentMethods.length ? (
          <>
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-h-eef6f5 text-brand">
            <Receipt size={20} />
          </span>
          <div>
            <h2 className="font-semibold">ادفعت؟ ابعت إيصال التحويل</h2>
            <p className="mt-0.5 text-[13px] text-muted">حوّل على الرقم اللي فوق، وارفع صورة التحويل هنا. المعمل هيأكد الدفعة.</p>
          </div>
        </div>
        <div className={`mt-4 rounded-xl p-3 ${due > 0 ? "bg-h-fef3f2" : "bg-page"}`}>
          <p className="text-[13px] text-muted">المستحق عليك حاليًا</p>
          <p className={`mt-0.5 text-2xl font-bold ${due > 0 ? "text-danger" : "text-ok"}`}>
            {due > 0 ? formatEGP(due) : "مفيش مستحقات عليك حاليًا"}
          </p>
          {balanceView.kind === "credit" ? (
            <p className="mt-1 text-[13px] text-ok">ليك رصيد {formatEGP(balanceView.amount)} عند المعمل، بيتخصم من الطلبات الجاية.</p>
          ) : null}
        </div>
          <SubmitForm action={submitPaymentClaim} submitLabel="ابعت الإيصال" fullWidth resetOnSuccess className="mt-4 space-y-3">
            <input type="hidden" name="token" value={token} />
            <ClaimAmountField due={due} />
            <ClaimMethodFields methods={doctor.paymentMethods.map((method) => method.kind)} />
            <label className="block">
              <span className="mb-1 block text-sm font-medium">رقم العملية (اختياري)</span>
              <input
                name="reference"
                dir="ltr"
                maxLength={60}
                className="h-11 w-full rounded-lg border border-line bg-h-ffffff px-3 text-sm"
              />
            </label>
            <div>
              <span className="mb-1 block text-sm font-medium">صورة الإيصال</span>
              <FileDrop
                name="proof"
                required
                accept="image/jpeg,image/png,image/webp"
                title="اضغط عشان ترفع صورة الإيصال"
                hint="لقطة شاشة من التطبيق أو صورة. JPG أو PNG أو WebP، 5 ميجا كحد أقصى."
              />
            </div>
          </SubmitForm>
          </>
        ) : null}

        {claims.length ? (
          <div className={doctor.paymentMethods.length ? "mt-5 border-t border-line pt-4" : ""}>
            <h3 className="mb-2 text-sm font-semibold">إيصالاتك</h3>
            <ul className="flex flex-col gap-2 text-sm">
              {claims.map((claim) => {
                const status = CLAIM_TEXT[claim.status] ?? CLAIM_TEXT.pending;
                return (
                  <li key={claim.created_at} className="flex flex-col gap-0.5 rounded-lg bg-page p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        {formatEGP(Number(claim.amount))} · {paymentMethodName(claim.method, claim.method_label)}
                      </span>
                      <span className={`text-[13px] font-medium ${status.className}`}>{status.label}</span>
                    </div>
                    <span className="text-[12px] text-muted">
                      اتبعت {formatDateTimeAr(claim.created_at)}
                      {claim.transferred_on ? ` · التحويل ${formatDateAr(claim.transferred_on)}` : ""}
                    </span>
                    {claim.reference ? (
                      <span className="text-[12px] text-muted" dir="auto">
                        رقم العملية {claim.reference}
                      </span>
                    ) : null}
                    {claim.status === "rejected" ? (
                      <span className="text-[13px] text-danger">
                        {claim.reject_reason ? `السبب: ${claim.reject_reason}. ` : ""}
                        {doctor.paymentMethods.length ? "ابعت إيصال جديد من فوق." : ""}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </section>
      ) : null}

      <section className="rounded-2xl bg-h-ffffff p-4 shadow-sm">
        <h2 className="mb-3 font-semibold">شغل الشهر</h2>
        {info.month_orders.length ? (
          <ul className="flex flex-col gap-3">
            {info.month_orders.map((order) => (
              <li key={`${order.number}-${order.delivered_on}`} className="flex items-start justify-between gap-3 text-sm">
                <div>
                  <p className="font-medium">{order.patient}</p>
                  <p className="text-[13px] text-muted">
                    {orderCode(order.number)} · {order.procedure} · {formatDateAr(order.delivered_on)}
                  </p>
                </div>
                <span className="font-semibold">{formatEGP(Number(order.price))}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">مفيش تسليمات في الشهر ده.</p>
        )}
      </section>
    </div>
  );
}

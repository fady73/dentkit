import { DateField } from "@/components/date-field";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, FlaskConical, MapPin, Phone } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { PaymentBadge } from "@/components/orders-table";
import { ConfirmDelete } from "@/components/confirm-delete";
import { PaymentOrderFields } from "@/components/payment-order-fields";
import { loadOrderAllocations, loadPayableOrders } from "@/lib/order-payments";
import { SubmitForm } from "@/components/submit-form";
import { Card, EmptyState, Field, Pill, buttonClass, inputClass, tdClass, thClass, trClass } from "@/components/ui";
import { requireMoney } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { catalogNames, getCatalog } from "@/lib/queries";
import { formatEGP, invoiceNumber } from "@/lib/domain/billing";
import { loadDoctorLedgers } from "@/lib/balances";
import { amountDue, creditOf, formatBalance } from "@/lib/domain/balance";
import { computeMonthStatement, computeReceivable } from "@/lib/domain/receivables";
import { defaultPaidOn } from "@/lib/domain/payment-claims";
import { ReviewPanel } from "../../payments/transfers/review-panel";
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, paymentMethodName, type PaymentMethod } from "@/lib/domain/catalog";
import {
  addMonths,
  cairoToday,
  formatDateAr,
  formatDateTimeAr,
  isValidMonthKey,
  monthBounds,
  monthKeyOf,
  monthLabel,
  monthNumbers,
} from "@/lib/domain/dates";
import { formatPhone, whatsAppLink } from "@/lib/domain/phone";
import { monthBalanceMessage, paymentReminderMessage, withLabSignature } from "@/lib/domain/messages";
import { doctorPageUrl } from "@/lib/doctor-link";
import { totalOf } from "@/lib/domain/pricing";
import { formatTeeth } from "@/lib/domain/teeth";
import { orderCode } from "@/lib/types";
import { PaymentReminderButton } from "@/components/payment-reminder-button";
import { FeatureLock } from "@/components/feature-lock";
import { getLabAccess } from "@/lib/plan-access";
import { hasFeature } from "@/lib/plans";
import { deletePayment, logPaymentReminder, recordPayment, refundDoctorCredit } from "../actions";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

type ClaimRow = {
  id: string;
  amount: number;
  method: string;
  method_label: string | null;
  reference: string | null;
  transferred_on: string | null;
  proof_path: string;
  status: string;
  reject_reason: string | null;
  created_at: string;
};

const METHOD_TONE: Record<PaymentMethod, "gray" | "teal" | "blue"> = {
  cash: "gray",
  instapay: "teal",
  transfer: "blue",
  vodafone_cash: "teal",
};

const CLAIM_STATUS: Record<string, { label: string; tone: "gray" | "green" | "red" | "amber" }> = {
  pending: { label: "بانتظار تأكيدك", tone: "amber" },
  confirmed: { label: "اتأكد", tone: "green" },
  rejected: { label: "اترفض", tone: "red" },
};

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ doctorId: string }>;
  searchParams: Promise<{ m?: string; pay?: string; refund?: string }>;
}) {
  const ctx = await requireMoney();
  const { doctorId } = await params;
  const query = await searchParams;
  const today = cairoToday();
  const month = query.m && isValidMonthKey(query.m) ? query.m : monthKeyOf(today);
  const { start, end } = monthBounds(month);
  const supabase = await createClient();

  const { data: doctor } = await supabase
    .from("doctors")
    .select("id, number, name, clinic, phone")
    .eq("id", doctorId)
    .maybeSingle();
  if (!doctor) notFound();

  const [{ data: items }, { data: payments }, catalog, allocations] = await Promise.all([
    supabase
      .from("orders")
      .select("id, number, delivered_on, procedure_code, teeth, kind, order_pricing(total_price)")
      .eq("doctor_id", doctorId)
      .eq("status", "delivered")
      .is("cancelled_at", null)
      .gte("delivered_on", start)
      .lt("delivered_on", end)
      .order("delivered_on")
      .order("number"),
    supabase
      .from("payments")
      .select("id, amount, method, method_label, paid_on, note")
      .eq("doctor_id", doctorId)
      .gte("paid_on", start)
      .lt("paid_on", end)
      .order("paid_on"),
    getCatalog(),
    loadOrderAllocations(supabase, [doctorId]),
  ]);

  // الطلبات بسعرها الإجمالي من order_pricing (الفني مش بيوصل للصفحة دي أصلاً)
  const orderItems = (items ?? []).map((item) => ({
    ...item,
    price: totalOf((item as { order_pricing?: unknown }).order_pricing),
  }));

  // إيصالات الدكتور (من بوابته) + آخر تذكير اتبعت
  const { data: claimData } = await supabase
    .from("payment_claims")
    .select("id, amount, method, method_label, reference, transferred_on, proof_path, status, reject_reason, created_at")
    .eq("doctor_id", doctorId)
    .order("created_at", { ascending: false })
    .limit(10);
  const claims = (claimData ?? []) as ClaimRow[];
  const pendingClaims = claims.filter((claim) => claim.status === "pending");
  const proofUrls: Record<string, string> = {};
  await Promise.all(
    pendingClaims.map(async (claim) => {
      const { data } = await supabase.storage.from("payment-proofs").createSignedUrl(claim.proof_path, 600);
      if (data?.signedUrl) proofUrls[claim.id] = data.signedUrl;
    }),
  );

  const { data: lastReminder } = await supabase
    .from("whatsapp_messages")
    .select("created_at")
    .eq("doctor_id", doctorId)
    .eq("kind", "payment_reminder")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // الطلب اللي كل دفعة مربوطة بيه (لو migration 015 لسه ما اتنفذتش مش هتظهر روابط)
  const paymentIds = (payments ?? []).map((payment) => payment.id);
  const orderByPayment: Record<string, number> = {};
  if (paymentIds.length) {
    const { data: links } = await supabase.from("payments").select("id, order:orders(number)").in("id", paymentIds);
    for (const link of (links ?? []) as unknown as { id: string; order: { number: number } | { number: number }[] | null }[]) {
      const order = Array.isArray(link.order) ? link.order[0] : link.order;
      if (order) orderByPayment[link.id] = order.number;
    }
  }

  // الطلبات اللي لسه عليها فلوس، عشان نربط الدفعة بطلب (الأقدم أولاً)
  const payableOrders = query.pay ? await loadPayableOrders(supabase, doctorId) : [];

  const names = catalogNames(catalog);
  // كشف الشهر بالرصيد المرحّل: رصيد أول الشهر (دين أو رصيد دائن) + شغل الشهر - مدفوعات الشهر = رصيد آخر الشهر
  const ledger = (await loadDoctorLedgers(supabase, { doctorIds: [doctorId] })).get(doctorId) ?? { orders: [], payments: [] };
  const statement = computeMonthStatement({ ...ledger, month });
  const current = computeReceivable({ ...ledger, currentMonth: monthKeyOf(today) });
  const summary = { billed: statement.billed, paid: statement.paid, remaining: statement.closing };
  const closingView = formatBalance(statement.closing, "lab");
  const openingView = formatBalance(statement.opening, "doctor");
  const invoiceClosingView = formatBalance(statement.closing, "doctor");
  const currentView = formatBalance(current.balance, "lab");
  const dueNow = amountDue(current.balance);
  const creditNow = creditOf(current.balance);
  const paidPct = summary.billed > 0 ? Math.min(100, (Math.max(summary.paid, 0) / summary.billed) * 100) : 0;
  const { year, month: monthNumber } = monthNumbers(month);
  const invoiceNo = invoiceNumber(year, monthNumber, doctor.number);
  const label = monthLabel(month);
  const hasItems = orderItems.length > 0;
  const access = await getLabAccess(ctx.lab.id);
  const canRemind = hasFeature(access, "payment_reminders");
  const portalUrl = await doctorPageUrl(supabase, doctorId, "/account");

  const summaryText = withLabSignature(
    monthBalanceMessage({
      monthLabel: label,
      remaining: statement.closing,
      url: portalUrl,
    }),
    ctx.lab.name,
  );
  const reminderText = withLabSignature(
    paymentReminderMessage({ doctorName: doctor.name, remaining: dueNow, url: portalUrl }),
    ctx.lab.name,
  );

  const base = `/accounts/${doctorId}?m=${month}`;

  return (
    <>
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/accounts?m=${month}`} className="text-sm text-brand hover:underline">
            الحسابات
          </Link>
          <span className="text-muted">/</span>
          <div className="flex items-center gap-1 rounded-lg border border-line bg-h-ffffff p-1">
            <Link
              href={`/accounts/${doctorId}?m=${addMonths(month, -1)}`}
              aria-label="الشهر السابق"
              className="flex size-8 items-center justify-center rounded-md hover:bg-page"
            >
              <ChevronRight size={18} />
            </Link>
            <span className="min-w-28 text-center text-sm font-medium">{label}</span>
            <Link
              href={`/accounts/${doctorId}?m=${addMonths(month, 1)}`}
              aria-label="الشهر التالي"
              className="flex size-8 items-center justify-center rounded-md hover:bg-page"
            >
              <ChevronLeft size={18} />
            </Link>
          </div>
          <Pill tone={closingView.kind === "owes" ? "red" : "green"}>{closingView.text}</Pill>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`${base}&pay=1`} className={buttonClass("primary")}>
            تسجيل دفعة
          </Link>
          {creditNow > 0 ? (
            <Link href={`${base}&refund=1`} className={buttonClass("secondary")}>
              رد مبلغ للدكتور
            </Link>
          ) : null}
          {hasItems ? (
            <a
              href={whatsAppLink(doctor.phone, summaryText)}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("secondary")}
            >
              إرسال الملخص على واتساب
            </a>
          ) : null}
          {dueNow > 0 && doctor.phone && !canRemind ? (
            <FeatureLock
              feature="payment_reminders"
              labName={ctx.lab.name}
              current={access.plan}
              isOwner
              variant="inline"
            />
          ) : null}
          {dueNow > 0 && doctor.phone && canRemind ? (
            <PaymentReminderButton
              href={whatsAppLink(doctor.phone, reminderText)}
              doctorId={doctorId}
              body={reminderText}
              logAction={logPaymentReminder}
            />
          ) : null}
          <PrintButton />
        </div>
      </div>

      <Card className="no-print mx-auto mb-4 w-full max-w-[980px] p-5">
        <p className="text-sm text-muted">رصيد {doctor.name} آخر {label}</p>
        <p className={`mt-1 text-3xl font-semibold ${closingView.textClass}`}>{closingView.text}</p>
        {closingView.kind === "credit" ? (
          <p className="mt-1 text-[13px] text-muted">الرصيد ده بيتخصم تلقائيًا من فواتيره الجاية.</p>
        ) : null}
        {current.balance !== statement.closing ? (
          <p className="mt-1 text-[13px] text-muted">
            رصيده دلوقتي (بعد كل الدفعات والطلبات): <span className={currentView.textClass}>{currentView.text}</span>
          </p>
        ) : null}
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm">
          {openingView.kind !== "settled" ? (
            <div className="col-span-2">
              <p className="text-muted">{statement.opening < 0 ? "رصيد سابق له" : "رصيد سابق عليه"}</p>
              <p className={`mt-0.5 font-medium ${openingView.textClass}`}>{formatEGP(openingView.amount)}</p>
            </div>
          ) : null}
          <div>
            <p className="text-muted">إجمالي الشهر</p>
            <p className="mt-0.5 font-medium">{formatEGP(summary.billed)}</p>
          </div>
          <div>
            <p className="text-muted">المدفوع</p>
            <p className="mt-0.5 font-medium text-brand">{formatEGP(summary.paid)}</p>
          </div>
        </div>
      </Card>

      {claims.length > 0 || lastReminder ? (
        <Card className="no-print mx-auto mb-4 w-full max-w-[980px] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">
              إيصالات الدكتور والتذكيرات{" "}
              <Link href={`/payments/transfers?doctor=${doctorId}`} className="ms-2 text-[13px] font-medium text-brand">
                كل التحويلات
              </Link>
            </h3>
            <span className="text-[13px] text-muted">
              {lastReminder?.created_at
                ? `آخر تذكير اتبعت: ${formatDateTimeAr(lastReminder.created_at)}`
                : "ما اتبعتش تذكير قبل كده"}
            </span>
          </div>

          {claims.length ? (
            <ul className="mt-4 space-y-3">
              {claims.map((claim) => {
                const status = CLAIM_STATUS[claim.status] ?? CLAIM_STATUS.pending;
                const method = claim.method as PaymentMethod;
                return (
                  <li key={claim.id} className="rounded-lg border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold">{formatEGP(Number(claim.amount))}</span>
                        <Pill tone={METHOD_TONE[method] ?? "gray"}>{paymentMethodName(claim.method, claim.method_label)}</Pill>
                        {claim.reference ? (
                          <span className="text-muted" dir="ltr">
                            مرجع {claim.reference}
                          </span>
                        ) : null}
                        <span className="text-[13px] text-muted">
                          {formatDateTimeAr(claim.created_at)}
                          {claim.transferred_on ? ` · تحويل ${formatDateAr(claim.transferred_on)}` : ""}
                        </span>
                      </div>
                      <Pill tone={status.tone}>{status.label}</Pill>
                    </div>

                    {claim.status === "rejected" && claim.reject_reason ? (
                      <p className="mt-2 text-[13px] text-danger">السبب: {claim.reject_reason}</p>
                    ) : null}

                    {claim.status === "pending" ? (
                      <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                        {proofUrls[claim.id] ? (
                          <a
                            href={proofUrls[claim.id]}
                            target="_blank"
                            rel="noreferrer"
                            className="block overflow-hidden rounded-lg border border-line bg-page"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={proofUrls[claim.id]} alt="إيصال التحويل" className="max-h-64 w-full object-contain" />
                          </a>
                        ) : (
                          <p className="text-[13px] text-muted">الصورة مش متاحة دلوقتي.</p>
                        )}

                        <div>
                          <ReviewPanel
                            claimId={claim.id}
                            doctorId={doctorId}
                            amount={Number(claim.amount)}
                            due={dueNow}
                            defaultPaidOn={defaultPaidOn(claim.transferred_on, today)}
                          />
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-[13px] text-muted">مفيش إيصالات من بوابة الدكتور لسه.</p>
          )}
        </Card>
      ) : null}

      <article className="print-plain mx-auto w-full max-w-[980px] overflow-hidden rounded-xl border border-line bg-h-ffffff shadow-sm">
        <div className="h-1.5 w-full bg-gradient-to-l from-brand to-accent" />

        <div className="p-4 sm:p-6 md:p-10 print:p-10">
          <header className="flex flex-wrap items-start justify-between gap-4 rounded-xl bg-h-f9fafb p-4 sm:gap-6 sm:p-6">
            <div className="flex items-start gap-4">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand text-white shadow-sm">
                <FlaskConical size={24} />
              </div>
              <div className="flex flex-col gap-1">
                <h2 className="text-2xl font-semibold">{ctx.lab.name}</h2>
                {ctx.lab.address || ctx.lab.city ? (
                  <p className="flex items-center gap-1.5 text-sm text-muted">
                    <MapPin size={14} />
                    {[ctx.lab.address, ctx.lab.city].filter(Boolean).join("، ")}
                  </p>
                ) : null}
                {ctx.lab.phone ? (
                  <p className="flex items-center gap-1.5 text-sm text-muted" dir="ltr">
                    <Phone size={14} />
                    {formatPhone(ctx.lab.phone)}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex flex-col items-start gap-1.5 sm:items-end">
              <span className="inline-flex items-center rounded-full bg-h-e6f4f3 px-2.5 py-0.5 text-xs font-medium text-brand" dir="ltr">
                {invoiceNo}
              </span>
              <h1 className="mt-1 text-xl font-semibold text-brand sm:text-2xl">فاتورة {label}</h1>
              <p className="text-sm font-medium">{doctor.name}{doctor.clinic ? ` — ${doctor.clinic}` : ""}</p>
              <p className="text-[13px] text-muted">تاريخ الإصدار: {formatDateAr(today)}</p>
            </div>
          </header>

          {hasItems ? (
            <section className="mt-8">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-base font-semibold">
                  <span className="size-2 rounded-full bg-brand" />
                  بيان الأعمال والتركيبات
                </h3>
                <span className="text-[13px] text-muted">{formatCount(orderItems.length, NOUNS.order)} مكتملة</span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="table-cards w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={thClass}>رقم الطلب</th>
                      <th className={thClass}>التاريخ</th>
                      <th className={thClass}>التركيبة</th>
                      <th className={thClass}>الأسنان</th>
                      <th className={thClass}>السعر</th>
                      <th className={thClass}>الدفع</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderItems.map((item) => (
                      <tr key={item.id} className={trClass}>
                        <td className={tdClass}>
                          <Link href={`/orders/${item.id}`} className="font-medium text-brand hover:underline" dir="ltr">
                            {orderCode(item.number)}
                          </Link>
                        </td>
                        <td className={`${tdClass} text-muted`}>{item.delivered_on ? formatDateAr(item.delivered_on) : "—"}</td>
                        <td className={tdClass}>
                          {names[item.procedure_code] ?? item.procedure_code}
                          {item.kind === "remake" ? <span className="ms-2 text-[13px] text-warn">إعادة تصنيع</span> : null}
                          {item.kind === "repair" ? <span className="ms-2 text-[13px] text-warn">إصلاح</span> : null}
                        </td>
                        <td className={tdClass}>
                          <span className="inline-flex items-center rounded bg-h-f2f4f7 px-2 py-0.5 text-xs font-medium" dir="ltr">
                            {formatTeeth(item.teeth)}
                          </span>
                        </td>
                        <td className={`${tdClass} font-medium`}>{formatEGP(Number(item.price))}</td>
                        <td className={tdClass}>
                          <PaymentBadge price={Number(item.price)} paid={allocations[item.id]?.paid ?? 0} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-6 flex justify-end">
                <div className="flex w-full max-w-sm flex-col gap-3 rounded-xl bg-h-f9fafb p-5">
                  {openingView.kind !== "settled" ? (
                    <div className="flex items-center justify-between text-sm text-muted">
                      <span>{statement.opening < 0 ? "رصيد سابق لك" : "رصيد سابق عليك"}</span>
                      <span className={`font-medium ${openingView.textClass}`}>{formatEGP(openingView.amount)}</span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between text-sm text-muted">
                    <span>إجمالي الشهر</span>
                    <span className="font-medium text-ink">{formatEGP(summary.billed)}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm text-muted">
                    <span>المدفوع</span>
                    <span className="font-medium text-brand">{formatEGP(summary.paid)}</span>
                  </div>
                  <div className="my-1 h-1.5 w-full overflow-hidden rounded-full bg-h-e6e8ec">
                    <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${paidPct.toFixed(1)}%` }} />
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-h-ffffff px-3 py-2.5 shadow-sm">
                    <span className="font-semibold">
                      {invoiceClosingView.kind === "credit" ? "رصيدك عندنا" : "الباقي"}
                    </span>
                    <span className={`text-lg font-semibold ${invoiceClosingView.kind === "credit" ? "text-ok" : "text-brand"}`}>
                      {invoiceClosingView.kind === "settled" ? "خالص" : formatEGP(invoiceClosingView.amount)}
                    </span>
                  </div>
                  {invoiceClosingView.kind === "credit" ? (
                    <p className="text-[13px] text-muted">الرصيد ده بيتخصم من فواتيرك الجاية.</p>
                  ) : null}
                </div>
              </div>
            </section>
          ) : (
            <EmptyState title={`لا بنود في ${monthLabel(month).split(" ")[0]}.`} description="الطلبات المتسلّمة في الشهر ده هتظهر هنا." />
          )}

          <section className="mt-10">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-semibold">
                <span className="size-2 rounded-full bg-accent" />
                سجل الدفعات المستلمة
              </h3>
              <span className="text-[13px] text-muted">{formatCount((payments ?? []).length, NOUNS.payment)}</span>
            </div>
            {(payments ?? []).length ? (
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="table-cards w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={thClass}>التاريخ</th>
                      <th className={thClass}>المبلغ</th>
                      <th className={thClass}>الطلب</th>
                      <th className={thClass}>الطريقة</th>
                      <th className={thClass}>ملاحظة</th>
                      <th className={`${thClass} no-print`} />
                    </tr>
                  </thead>
                  <tbody>
                    {(payments ?? []).map((payment) => (
                      <tr key={payment.id} className={trClass}>
                        <td className={`${tdClass} text-muted`}>{formatDateAr(payment.paid_on)}</td>
                        <td className={`${tdClass} font-medium ${Number(payment.amount) < 0 ? "text-danger" : ""}`}>
                          {formatEGP(Number(payment.amount))}
                          {Number(payment.amount) < 0 ? <span className="ms-2 text-[13px] text-muted">رد مبلغ</span> : null}
                        </td>
                        <td className={`${tdClass} text-muted`} dir="ltr">
                          {orderByPayment[payment.id] ? orderCode(orderByPayment[payment.id]) : "عامة"}
                        </td>
                        <td className={tdClass}>
                          <Pill tone={METHOD_TONE[payment.method as PaymentMethod] ?? "gray"}>
                            {paymentMethodName(payment.method, (payment as { method_label?: string | null }).method_label)}
                          </Pill>
                        </td>
                        <td className={`${tdClass} text-muted`}>{payment.note ?? "—"}</td>
                        <td className={`${tdClass} no-print`}>
                          <ConfirmDelete
                            action={deletePayment}
                            fields={{ payment_id: payment.id, doctor_id: doctorId, month }}
                            ariaLabel="حذف الدفعة"
                            title={Number(payment.amount) < 0 ? "حذف رد المبلغ؟" : "حذف الدفعة؟"}
                            description={
                              Number(payment.amount) < 0
                                ? `هيتحذف رد ${formatEGP(Math.abs(Number(payment.amount)))} بتاريخ ${formatDateAr(payment.paid_on)}. رصيد الدكتور عندك هيزيد بنفس المبلغ، ومينفعش تتراجع.`
                                : `هتتحذف دفعة ${formatEGP(Number(payment.amount))} بتاريخ ${formatDateAr(payment.paid_on)}${
                                    orderByPayment[payment.id] ? ` المسجلة على الطلب ${orderCode(orderByPayment[payment.id])}` : ""
                                  }. الباقي على الدكتور هيزيد بنفس المبلغ، ومينفعش تتراجع.`
                            }
                            confirmLabel="نعم، احذف الدفعة"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title={`مفيش دفعات في ${monthLabel(month).split(" ")[0]}.`} />
            )}
          </section>
        </div>
      </article>

      {query.pay ? (
        <div className="no-print fixed inset-0 z-40 flex">
          <Link href={base} aria-label="إغلاق" className="flex-1 bg-black/40" />
          <aside className="flex w-[92vw] max-w-[420px] flex-col overflow-y-auto bg-h-ffffff p-5 shadow-xl sm:p-6">
            <h2 className="text-xl font-semibold">تسجيل دفعة</h2>
            <p className="mb-5 mt-1 text-muted">
              {doctor.name} — {currentView.text}
            </p>
            <SubmitForm
              action={recordPayment}
              submitLabel="حفظ"
              className="space-y-5"
              footerExtra={
                <Link href={base} className={buttonClass("secondary")}>
                  إلغاء
                </Link>
              }
            >
              <input type="hidden" name="doctor_id" value={doctorId} />
              <input type="hidden" name="month" value={month} />
              <PaymentOrderFields orders={payableOrders} />
              <Field label="التاريخ">
                <DateField name="paid_on" defaultValue={today} required />
              </Field>
              <Field label="الطريقة">
                <select name="method" className={inputClass} defaultValue="cash">
                  {PAYMENT_METHODS.map((method) => (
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

      {query.refund && creditNow > 0 ? (
        <div className="no-print fixed inset-0 z-40 flex">
          <Link href={base} aria-label="إغلاق" className="flex-1 bg-black/40" />
          <aside className="flex w-[92vw] max-w-[420px] flex-col overflow-y-auto bg-h-ffffff p-5 shadow-xl sm:p-6">
            <h2 className="text-xl font-semibold">رد مبلغ للدكتور</h2>
            <p className="mb-5 mt-1 text-muted">
              {doctor.name} — {currentView.text}. الرد بيقلّل رصيده عندك بنفس المبلغ.
            </p>
            <SubmitForm
              action={refundDoctorCredit}
              submitLabel="تسجيل الرد"
              className="space-y-5"
              footerExtra={
                <Link href={base} className={buttonClass("secondary")}>
                  إلغاء
                </Link>
              }
            >
              <input type="hidden" name="doctor_id" value={doctorId} />
              <Field label={`المبلغ (أقصى حد ${formatEGP(creditNow)})`}>
                <input name="amount" required inputMode="decimal" dir="ltr" defaultValue={String(creditNow)} className={inputClass} />
              </Field>
              <Field label="التاريخ">
                <DateField name="paid_on" defaultValue={today} required />
              </Field>
              <Field label="طريقة الرد">
                <select name="method" className={inputClass} defaultValue="cash">
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {PAYMENT_METHOD_LABELS[method]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="ملاحظة">
                <input name="note" dir="auto" maxLength={200} className={inputClass} />
              </Field>
            </SubmitForm>
          </aside>
        </div>
      ) : null}
    </>
  );
}

import Link from "next/link";
import clsx from "clsx";
import { AlertTriangle, BadgeCheck, CircleDollarSign, MessageCircle, Receipt, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { FinanceTabs } from "@/components/finance-tabs";
import { Card, EmptyState, tdClass, thClass, trClass } from "@/components/ui";
import { requireMoney } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatEGP } from "@/lib/domain/billing";
import { loadDoctorBalances } from "@/lib/balances";
import { balanceKind, creditOf, formatBalance } from "@/lib/domain/balance";
import { cairoToday, formatDateAr, monthBounds, monthKeyOf, monthLabel } from "@/lib/domain/dates";
import { whatsAppLink } from "@/lib/domain/phone";
import { withLabSignature } from "@/lib/domain/messages";
import { computeReceivable, receivableStatus, type Receivable, type ReceivableStatus } from "@/lib/domain/receivables";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

export const metadata = { title: "المستحقات | DentKit" };

const FILTERS = [
  { key: "all", label: "الكل" },
  { key: "unpaid", label: "عليهم باقي" },
  { key: "overdue", label: "متأخرين" },
  { key: "settled", label: "مسددين" },
  { key: "credit", label: "لهم رصيد" },
] as const;

const STATUS_STYLE: Record<ReceivableStatus, { label: string; className: string }> = {
  settled: { label: "مسدّد", className: "bg-h-ecfdf3 text-ok" },
  due: { label: "عليه باقي", className: "bg-h-fffaeb text-warn" },
  overdue: { label: "متأخر", className: "bg-h-fef3f2 text-danger" },
};

type Row = { id: string; name: string; clinic: string | null; phone: string; receivable: Receivable; status: ReceivableStatus };

export default async function ReceivablesPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const ctx = await requireMoney();
  const { f } = await searchParams;
  const filter = FILTERS.some((item) => item.key === f) ? (f as (typeof FILTERS)[number]["key"]) : "unpaid";
  const supabase = await createClient();
  const today = cairoToday();
  const currentMonth = monthKeyOf(today);
  const { start, end } = monthBounds(currentMonth);

  const [doctorsRes, balances, paymentsRes, expensesRes] = await Promise.all([
    supabase.from("doctors").select("id, name, clinic, phone").order("name"),
    // الأرصدة بالترقيم (من غير قطع عند 1000 صف) ومن نفس الدالة اللي بتحسب في كل الصفحات
    loadDoctorBalances(supabase, { labId: ctx.lab.id }),
    supabase.from("payments").select("amount, paid_on").gte("paid_on", start).lt("paid_on", end),
    supabase.from("expenses").select("amount").gte("spent_on", start).lt("spent_on", end),
  ]);

  const allRows: Row[] = (doctorsRes.data ?? []).map((doctor) => {
    const receivable =
      balances.get(doctor.id) ?? computeReceivable({ orders: [], payments: [], currentMonth });
    return { ...doctor, receivable, status: receivableStatus(receivable) };
  });

  // الأكتر تأخيراً الأول، وبعدين الأكبر مبلغاً
  const sorted = [...allRows].sort(
    (a, b) => b.receivable.monthsOverdue - a.receivable.monthsOverdue || b.receivable.balance - a.receivable.balance,
  );
  const rows = sorted.filter((row) => {
    if (filter === "all") return row.receivable.billed > 0 || row.receivable.paid > 0;
    if (filter === "unpaid") return row.status !== "settled";
    if (filter === "overdue") return row.status === "overdue";
    if (filter === "credit") return balanceKind(row.receivable.balance) === "credit";
    return balanceKind(row.receivable.balance) === "settled" && (row.receivable.billed > 0 || row.receivable.paid > 0);
  });

  const unpaidRows = allRows.filter((row) => row.status !== "settled");
  const overdueRows = allRows.filter((row) => row.status === "overdue");
  const totalDue = unpaidRows.reduce((total, row) => total + row.receivable.balance, 0);
  const overdueAmount = overdueRows.reduce((total, row) => total + row.receivable.previous + row.receivable.older, 0);

  const creditRows = allRows.filter((row) => balanceKind(row.receivable.balance) === "credit");
  const totalCredit = creditRows.reduce((total, row) => total + creditOf(row.receivable.balance), 0);
  const collectedThisMonth = (paymentsRes.data ?? []).reduce((total, payment) => total + Number(payment.amount), 0);
  const expensesThisMonth = expensesRes.error ? null : (expensesRes.data ?? []).reduce((total, row) => total + Number(row.amount), 0);

  const counts: Record<(typeof FILTERS)[number]["key"], number> = {
    all: allRows.filter((row) => row.receivable.billed > 0 || row.receivable.paid > 0).length,
    unpaid: unpaidRows.length,
    overdue: overdueRows.length,
    settled: allRows.filter(
      (row) => balanceKind(row.receivable.balance) === "settled" && (row.receivable.billed > 0 || row.receivable.paid > 0),
    ).length,
    credit: creditRows.length,
  };

  const kpis = [
    { label: "إجمالي المستحق على الدكاترة", value: formatEGP(totalDue), hint: `${formatCount(unpaidRows.length, NOUNS.doctor)} عليهم باقي`, icon: Wallet, tone: "text-ink" },
    ...(creditRows.length
      ? [
          {
            label: "أرصدة الدكاترة عندنا",
            value: formatEGP(totalCredit),
            hint: `${formatCount(creditRows.length, NOUNS.doctor)} دفعوا زيادة (بتتخصم من فواتيرهم الجاية)`,
            icon: BadgeCheck,
            tone: "text-ok",
          },
        ]
      : []),
    {
      label: "متأخر من شهور فاتت",
      value: formatEGP(overdueAmount),
      hint: overdueRows.length ? `${formatCount(overdueRows.length, NOUNS.doctor)} متأخرين` : "مفيش متأخرات",
      icon: AlertTriangle,
      tone: overdueAmount > 0 ? "text-danger" : "text-ok",
    },
    { label: `دخل ${monthLabel(currentMonth)}`, value: formatEGP(collectedThisMonth), hint: "دفعات اتحصلت الشهر ده", icon: TrendingUp, tone: "text-h-446463" },
    {
      label: `صرف ${monthLabel(currentMonth)}`,
      value: expensesThisMonth == null ? "—" : formatEGP(expensesThisMonth),
      hint: expensesThisMonth == null ? "شغّل migration 006 للمصروفات" : "من صفحة المصروفات",
      icon: TrendingDown,
      tone: "text-warn",
    },
  ];

  return (
    <div className="flex flex-col">
      <FinanceTabs active="receivables" />

      <div className="mb-6 flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-lg bg-h-e9edff text-brand">
          <CircleDollarSign size={24} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">المستحقات على الدكاترة</h1>
          <p className="text-[13px] text-muted">مين عليه كام، ومين متأخر، ومين لسه ما دفعش، من أول ما اشتغلت</p>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(({ label, value, hint, icon: Icon, tone }) => (
          <div key={label} className="flex items-center justify-between rounded-xl bg-h-ffffff p-5 shadow-sm">
            <div>
              <p className="text-xs font-semibold text-h-6e7978">{label}</p>
              <p className={clsx("mt-2 text-2xl font-semibold", tone)}>{value}</p>
              <p className="mt-1 text-[13px] text-muted">{hint}</p>
            </div>
            <span className="flex size-11 items-center justify-center rounded-xl bg-h-f1f3ff text-brand">
              <Icon size={22} />
            </span>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <Link
            key={item.key}
            href={`/receivables?f=${item.key}`}
            className={clsx(
              "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
              filter === item.key ? "bg-brand text-white" : "bg-h-ffffff text-h-3e4948 shadow-sm hover:bg-h-e9edff",
            )}
          >
            {item.label}
            <span className={clsx("rounded-full px-1.5 text-xs", filter === item.key ? "bg-white/20" : "bg-h-f1f3ff")}>
              {counts[item.key]}
            </span>
          </Link>
        ))}
      </div>

      <Card className="overflow-hidden border-transparent">
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="table-cards w-full border-collapse">
              <thead>
                <tr>
                  <th className={thClass}>الدكتور</th>
                  <th className={thClass}>الحالة</th>
                  <th className={thClass}>المستحق</th>
                  <th className={thClass}>الشهر ده</th>
                  <th className={thClass}>الشهر اللي فات</th>
                  <th className={thClass}>أقدم</th>
                  <th className={thClass}>آخر دفعة</th>
                  <th className={`${thClass} text-center`}>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const { receivable } = row;
                  const balanceView = formatBalance(receivable.balance, "lab");
                  const style =
                    balanceView.kind === "credit" ? { label: "له رصيد", className: "bg-h-ecfdf3 text-ok" } : STATUS_STYLE[row.status];
                  const reminder = withLabSignature(
                    `تذكير لطيف: المتبقي على حضرتك لدى المعمل ${formatEGP(receivable.balance)}.${
                      receivable.oldestUnpaidMonth ? ` (من ${monthLabel(receivable.oldestUnpaidMonth)})` : ""
                    } شكراً لتعاملكم معنا.`,
                    ctx.lab.name,
                  );
                  return (
                    <tr key={row.id} className={trClass}>
                      <td className={tdClass}>
                        <Link href={`/doctors/${row.id}?tab=account`} className="font-medium hover:text-brand">
                          {row.name}
                        </Link>
                        {row.clinic ? <p className="text-[13px] text-muted">{row.clinic}</p> : null}
                      </td>
                      <td className={tdClass}>
                        <span className={clsx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", style.className)}>
                          {row.status === "settled" ? <BadgeCheck size={14} /> : null}
                          {style.label}
                          {row.status === "overdue" ? ` ${receivable.monthsOverdue === 1 ? "شهر" : `${receivable.monthsOverdue} شهور`}` : ""}
                        </span>
                      </td>
                      <td className={clsx(tdClass, "text-base font-semibold", balanceView.textClass)}>
                        {balanceView.kind === "settled" ? "—" : balanceView.text}
                      </td>
                      <td className={tdClass}>{receivable.current > 0 ? formatEGP(receivable.current) : "—"}</td>
                      <td className={clsx(tdClass, receivable.previous > 0 && "font-medium text-warn")}>
                        {receivable.previous > 0 ? formatEGP(receivable.previous) : "—"}
                      </td>
                      <td className={clsx(tdClass, receivable.older > 0 && "font-semibold text-danger")}>
                        {receivable.older > 0 ? formatEGP(receivable.older) : "—"}
                      </td>
                      <td className={`${tdClass} whitespace-nowrap text-[13px] text-muted`}>
                        {receivable.lastPaymentOn ? formatDateAr(receivable.lastPaymentOn) : "لسه ما دفعش"}
                      </td>
                      <td className={tdClass}>
                        <div className="flex items-center justify-center gap-2">
                          {row.status !== "settled" ? (
                            <a
                              href={whatsAppLink(row.phone, reminder)}
                              target="_blank"
                              rel="noreferrer"
                              title="ابعت تذكير واتساب"
                              aria-label={`ابعت تذكير لـ ${row.name}`}
                              className="flex h-8 items-center gap-1.5 rounded-lg bg-h-c3e7e4/60 px-2.5 text-[13px] font-medium text-brand hover:bg-h-c3e7e4"
                            >
                              <MessageCircle size={16} />
                              تذكير
                            </a>
                          ) : null}
                          <Link
                            href={`/accounts/${row.id}?m=${currentMonth}`}
                            title="الفاتورة وتسجيل دفعة"
                            className="flex h-8 items-center gap-1.5 rounded-lg bg-h-f1f3ff px-2.5 text-[13px] font-medium hover:bg-h-e9edff"
                          >
                            <Receipt size={16} className="text-brand" />
                            دفعة
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={filter === "unpaid" || filter === "overdue" ? "مفيش حد عليه باقي دلوقتي" : "مفيش أطباء في القائمة دي."} />
        )}
      </Card>

      <p className="mt-4 text-[13px] text-muted">
        الحساب تراكمي: كل دفعة بتتخصم من أقدم فاتورة الأول. «متأخر» معناه إن عليه باقي من شهر سابق. الأرقام من الطلبات
        المتسلّمة والدفعات المسجلة.
      </p>
    </div>
  );
}

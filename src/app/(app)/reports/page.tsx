import { DateField } from "@/components/date-field";
import Link from "next/link";
import clsx from "clsx";
import { BarChart3, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Banner, Card, EmptyState, Field, inputClass, tdClass, thClass, trClass } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { SubmitForm } from "@/components/submit-form";
import { requireMoney } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { getMonthLedger } from "@/lib/accounts";
import { getLayoutCounts } from "@/lib/layout-counts";
import { catalogNames, getCatalog } from "@/lib/queries";
import { applyRecurringExpenses } from "@/lib/recurring";
import { getLabAccess } from "@/lib/plan-access";
import { hasFeature } from "@/lib/plans";
import { FeatureLock } from "@/components/feature-lock";
import { ConfirmDelete } from "@/components/confirm-delete";
import { TrendChart } from "@/components/trend-chart";
import { formatEGP } from "@/lib/domain/billing";
import { costOf, totalOf } from "@/lib/domain/pricing";
import { addMonths, cairoToday, formatDateAr, isValidMonthKey, monthBounds, monthKeyOf, monthLabel } from "@/lib/domain/dates";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_LABELS,
  buildTrend,
  profitByProcedure,
  profitSummary,
  totalsByCategory,
  type ExpenseCategory,
} from "@/lib/domain/expenses";
import { addExpense, addRecurringExpense, deleteExpense, deleteRecurringExpense } from "./actions";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

const TREND_MONTHS = 6;

export const metadata = { title: "التقارير | DentKit" };

type ExpenseRow = { id: string; category: string; amount: number; spent_on: string; note: string | null };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ m?: string; v?: string }> }) {
  const ctx = await requireMoney();
  const { m, v } = await searchParams;
  const today = cairoToday();
  const month = m && isValidMonthKey(m) ? m : monthKeyOf(today);
  const { start, end } = monthBounds(month);
  const supabase = await createClient();

  // المصروفات وصافي الربح من باقة احترافي. المصروفات المتكررة كمان. ربح التركيبة وربح الدكتور في مؤسسات.
  const access = await getLabAccess(ctx.lab.id);
  if (!hasFeature(access, "expenses")) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-lg bg-h-e9edff text-brand">
            <BarChart3 size={24} />
          </span>
          <div>
            <h1 className="text-2xl font-semibold">المصروفات والأرباح</h1>
            <p className="text-[13px] text-muted">تسجيل المصروفات وحساب صافي الربح</p>
          </div>
        </div>
        <FeatureLock feature="expenses" labName={ctx.lab.name} current={access.plan} isOwner className="max-w-xl" />
      </div>
    );
  }
  const canRecurring = hasFeature(access, "recurring_expenses");
  const canProfitPerItem = hasFeature(access, "profit_per_item");
  const canProfitPerDoctor = hasFeature(access, "profit_per_doctor");

  // تسجيل المصروفات المتكررة المستحقة قبل ما نقرا المصروفات
  if (canRecurring) await applyRecurringExpenses(supabase, ctx.lab.id, today);

  const trendStart = monthBounds(addMonths(month, -(TREND_MONTHS - 1))).start;
  const [ledger, doctorsRes, expensesRes, receivedRes, counts, trendOrdersRes, trendPaymentsRes, trendExpensesRes, costRes, recurringRes, catalog] =
    await Promise.all([
    getMonthLedger(supabase, month),
    supabase.from("doctors").select("id, name, clinic"),
    supabase
      .from("expenses")
      .select("id, category, amount, spent_on, note")
      .gte("spent_on", start)
      .lt("spent_on", end)
      .order("spent_on", { ascending: false }),
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .is("cancelled_at", null)
      .gte("received_on", start)
      .lt("received_on", end),
    getLayoutCounts(),
    supabase
      .from("orders")
      .select("order_pricing(total_price), delivered_on")
      .eq("status", "delivered")
      .is("cancelled_at", null)
      .gte("delivered_on", trendStart)
      .lt("delivered_on", end),
    supabase.from("payments").select("amount, paid_on").gte("paid_on", trendStart).lt("paid_on", end),
    supabase.from("expenses").select("amount, spent_on").gte("spent_on", trendStart).lt("spent_on", end),
    // تكلفة الطلب (migration 016). لو لسه ما اتنفذتش بنكمل من غيرها
    supabase
      .from("orders")
      .select("doctor_id, procedure_code, order_pricing(total_price, cost)")
      .eq("status", "delivered")
      .is("cancelled_at", null)
      .gte("delivered_on", start)
      .lt("delivered_on", end),
    supabase
      .from("recurring_expenses")
      .select("id, category, amount, day_of_month, note")
      .order("created_at"),
    getCatalog(),
  ]);

  const trend = buildTrend({
    endMonth: month,
    count: TREND_MONTHS,
    orders: ((trendOrdersRes.data ?? []) as { order_pricing: unknown; delivered_on: string }[]).map((row) => ({
      deliveredOn: row.delivered_on,
      price: totalOf(row.order_pricing),
    })),
    payments: ((trendPaymentsRes.data ?? []) as { amount: number; paid_on: string }[]).map((row) => ({
      paidOn: row.paid_on,
      amount: Number(row.amount),
    })),
    expenses: ((trendExpensesRes.data ?? []) as { amount: number; spent_on: string }[]).map((row) => ({
      spentOn: row.spent_on,
      amount: Number(row.amount),
    })),
  });

  const costMissing = Boolean(costRes.error);
  const costRows = (costRes.data ?? []) as { doctor_id: string; procedure_code: string; order_pricing: unknown }[];
  // تكلفة الطلبات المسلّمة لكل دكتور (لربح الدكتور في باقة مؤسسات)
  const costByDoctor: Record<string, number> = {};
  for (const row of costRows) costByDoctor[row.doctor_id] = (costByDoctor[row.doctor_id] ?? 0) + costOf(row.order_pricing);
  const procedureProfit = profitByProcedure(
    costRows.map((row) => ({
      code: row.procedure_code,
      price: totalOf(row.order_pricing),
      cost: costOf(row.order_pricing),
    })),
  );
  const names = catalogNames(catalog);
  const recurringMissing = Boolean(recurringRes.error);
  const recurring = (recurringRes.data ?? []) as {
    id: string;
    category: string;
    amount: number;
    day_of_month: number;
    note: string | null;
  }[];

  // لو جدول المصروفات لسه متعملش (migration 006) الصفحة تفضل شغالة من غيره
  const expensesMissing = Boolean(expensesRes.error);
  const expenses: ExpenseRow[] = ((expensesRes.data ?? []) as ExpenseRow[]).map((row) => ({ ...row, amount: Number(row.amount) }));
  const doctorsById = Object.fromEntries((doctorsRes.data ?? []).map((doctor) => [doctor.id, doctor]));

  const doctorRows = Object.entries(ledger)
    .map(([id, data]) => ({ id, ...data, doctor: doctorsById[id] }))
    .filter((row) => row.doctor)
    .sort((a, b) => b.billed - a.billed);

  const billed = doctorRows.reduce((total, row) => total + row.billed, 0);
  const collected = doctorRows.reduce((total, row) => total + row.paid, 0);
  const deliveredCount = doctorRows.reduce((total, row) => total + row.deliveredCount, 0);
  const arrears = doctorRows.filter((row) => row.remaining > 0);
  const arrearsTotal = arrears.reduce((total, row) => total + row.remaining, 0);

  const byCategory = totalsByCategory(expenses);
  const expensesTotal = Object.values(byCategory).reduce((total, value) => total + value, 0);
  const { cashProfit, billedProfit } = profitSummary({ billed, collected, expenses: expensesTotal });

  const kpis = [
    { label: "الإيراد (المفوتر)", value: formatEGP(billed), hint: `${formatCount(deliveredCount, NOUNS.order)} اتسلم`, tone: "text-brand" },
    { label: "المحصّل", value: formatEGP(collected), hint: `متبقي ${formatEGP(Math.max(arrearsTotal, 0))}`, tone: "text-h-446463" },
    { label: "المصروفات", value: formatEGP(expensesTotal), hint: `${expenses.length} بند`, tone: "text-warn" },
    {
      label: "ربح الشغل المسلّم",
      value: formatEGP(billedProfit),
      hint: "قيمة الطلبات اللي اتسلمت، ناقص مصاريف الشهر.",
      tone: billedProfit < 0 ? "text-danger" : "text-ok",
    },
    {
      label: "الكاش الفعلي",
      value: formatEGP(cashProfit),
      hint: "اللي اتحصّل فعلاً، ناقص مصاريف الشهر.",
      tone: cashProfit < 0 ? "text-danger" : "text-ok",
    },
  ];

  const categoryRows = EXPENSE_CATEGORIES.map((category) => ({ category, total: byCategory[category] })).filter((row) => row.total > 0);
  const maxCategory = Math.max(...categoryRows.map((row) => row.total), 1);
  const view = v === "doctors" || v === "expenses" || v === "work" ? v : "overview";
  const reportHref = (nextView: string, nextMonth = month) => {
    const query = new URLSearchParams({ m: nextMonth });
    if (nextView !== "overview") query.set("v", nextView);
    return `/reports?${query}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-lg bg-h-e9edff text-brand">
            <BarChart3 size={24} />
          </span>
          <div>
            <h1 className="text-2xl font-semibold">تقرير {monthLabel(month)}</h1>
            <p className="text-[13px] text-muted">{ctx.lab.name} — الإيراد والمصروفات والمتأخرات وأكتر الدكاترة تعامل</p>
          </div>
        </div>
        <div className="no-print flex items-center gap-3">
          <div className="flex items-center rounded-lg border border-line bg-h-ffffff p-1 shadow-sm">
            <Link href={reportHref(view, addMonths(month, -1))} aria-label="الشهر السابق" className="flex size-8 items-center justify-center rounded text-muted hover:bg-h-f1f3ff hover:text-brand">
              <ChevronRight size={20} />
            </Link>
            <span className="flex min-w-36 items-center justify-center gap-2 px-4 text-sm font-semibold">
              <CalendarDays size={18} className="text-brand" />
              {monthLabel(month)}
            </span>
            <Link href={reportHref(view, addMonths(month, 1))} aria-label="الشهر التالي" className="flex size-8 items-center justify-center rounded text-muted hover:bg-h-f1f3ff hover:text-brand">
              <ChevronLeft size={20} />
            </Link>
          </div>
          <PrintButton label="طباعة / حفظ PDF" variant="primary" />
        </div>
      </div>

      {expensesMissing ? (
        <div className="no-print [&>div]:mb-0">
          <Banner tone="warn">
            جدول المصروفات لسه مش موجود. نفّذ <span dir="ltr">supabase/migrations/006_expenses.sql</span> في Supabase عشان تسجّل المصروفات وتشوف الربح.
          </Banner>
        </div>
      ) : null}

      {costMissing || recurringMissing ? (
        <div className="no-print [&>div]:mb-0">
          <Banner tone="warn">
            عشان المصروفات المتكررة وتكلفة الخامات تشتغل، نفّذ <span dir="ltr">supabase/migrations/016_recurring_and_cost.sql</span> في Supabase.
          </Banner>
        </div>
      ) : null}

      <nav className="no-print inline-flex max-w-full gap-1 overflow-x-auto rounded-lg bg-h-e9edff p-1">
        {(
          [
            ["overview", "الملخص"],
            ["expenses", "المصروفات"],
            ["doctors", "الدكاترة"],
            ["work", "التركيبات"],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={reportHref(key)}
            className={clsx(
              "whitespace-nowrap rounded px-4 py-1.5 text-sm font-medium",
              view === key ? "bg-brand text-white shadow-sm" : "text-h-3e4948 hover:bg-h-ffffff",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      {view === "overview" ? (
      <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl bg-h-ffffff p-5 shadow-sm">
            <p className="text-xs font-semibold text-h-6e7978">{kpi.label}</p>
            <p className={clsx("mt-2 text-2xl font-semibold", kpi.tone)}>{kpi.value}</p>
            <p className="mt-1 text-[13px] text-muted">{kpi.hint}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-xl bg-h-ffffff px-5 py-3 text-sm shadow-sm">
        <span>
          اتسجل <span className="font-semibold">{receivedRes.count ?? 0}</span> طلب
        </span>
        <span>
          <span className="font-semibold">{arrears.length}</span> دكتور عليهم باقي
        </span>
        <span className={counts.late > 0 ? "text-danger" : undefined}>
          <span className="font-semibold">{counts.late}</span> طلب متأخر
        </span>
      </div>

      {hasFeature(access, "net_profit") ? (
        <Card className="border-transparent p-6">
          <h2 className="mb-1 text-lg font-semibold">ربح آخر {TREND_MONTHS} شهور</h2>
          <p className="mb-5 text-[13px] text-muted">
            من {monthLabel(trend[0].month)} لحد {monthLabel(month)}. الربح = المحصّل - المصروفات.
          </p>
          <TrendChart points={trend} />
        </Card>
      ) : null}
      </>
      ) : null}

      {view === "doctors" ? (
      <Card className="overflow-hidden border-transparent">
        <div className="bg-h-f1f3ff/60 px-6 py-4">
          <h2 className="text-lg font-semibold">الدكاترة حسب الإيراد</h2>
          <p className="text-[13px] text-muted">المتأخرات هنا هي الباقي على كل دكتور من حساب {monthLabel(month)}</p>
        </div>
        {doctorRows.length ? (
          <div className="overflow-x-auto">
            <table className="table-cards w-full border-collapse">
              <thead>
                <tr>
                  <th className={thClass}>الدكتور</th>
                  <th className={thClass}>الطلبات</th>
                  <th className={thClass}>المفوتر</th>
                  <th className={thClass}>المدفوع</th>
                  <th className={thClass}>الباقي</th>
                  <th className={thClass}>
                    {canProfitPerDoctor ? (
                      "الربح"
                    ) : (
                      <FeatureLock feature="profit_per_doctor" labName={ctx.lab.name} current={access.plan} isOwner variant="inline" />
                    )}
                  </th>
                </tr>
              </thead>
              <tbody>
                {doctorRows.map((row) => (
                  <tr key={row.id} className={trClass}>
                    <td className={`${tdClass} font-medium`}>
                      <Link href={`/accounts/${row.id}?m=${month}`} className="hover:text-brand">
                        {row.doctor.name}
                      </Link>
                      {row.doctor.clinic ? <span className="ms-2 text-[13px] font-normal text-muted">{row.doctor.clinic}</span> : null}
                    </td>
                    <td className={tdClass}>{row.deliveredCount}</td>
                    <td className={tdClass}>{formatEGP(row.billed)}</td>
                    <td className={`${tdClass} text-h-446463`}>{formatEGP(row.paid)}</td>
                    <td className={clsx(tdClass, row.remaining > 0 ? "font-semibold text-danger" : "text-muted")}>{formatEGP(row.remaining)}</td>
                    <td
                      className={clsx(
                        tdClass,
                        "font-semibold",
                        canProfitPerDoctor ? (row.billed - (costByDoctor[row.id] ?? 0) < 0 ? "text-danger" : "text-ok") : "text-muted",
                      )}
                    >
                      {canProfitPerDoctor ? formatEGP(row.billed - (costByDoctor[row.id] ?? 0)) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="مفيش حركة في الشهر ده. لما تسلّم طلبات أو تسجّل دفعات هتظهر هنا." />
        )}
      </Card>
      ) : null}

      {view === "work" && !canProfitPerItem ? (
        <FeatureLock feature="profit_per_item" labName={ctx.lab.name} current={access.plan} isOwner />
      ) : null}

      {view === "work" && canProfitPerItem ? (
      <Card className="overflow-hidden border-transparent">
        <div className="bg-h-f1f3ff/60 px-6 py-4">
          <h2 className="text-lg font-semibold">ربح كل تركيبة</h2>
          <p className="text-[13px] text-muted">
            الإيراد ناقص تكلفة الخامات للطلبات اللي اتسلمت في {monthLabel(month)}.
          </p>
        </div>
        {procedureProfit.length ? (
          <div className="overflow-x-auto">
            <table className="table-cards w-full border-collapse">
              <thead>
                <tr>
                  <th className={thClass}>التركيبة</th>
                  <th className={thClass}>الطلبات</th>
                  <th className={thClass}>الإيراد</th>
                  <th className={thClass}>تكلفة الخامات</th>
                  <th className={thClass}>الربح</th>
                  <th className={thClass}>الهامش</th>
                </tr>
              </thead>
              <tbody>
                {procedureProfit.map((row) => (
                  <tr key={row.code} className={trClass}>
                    <td className={`${tdClass} font-medium`}>{names[row.code] ?? row.code}</td>
                    <td className={tdClass}>{row.count}</td>
                    <td className={tdClass}>{formatEGP(row.revenue)}</td>
                    <td className={`${tdClass} text-warn`}>{row.cost > 0 ? formatEGP(row.cost) : "—"}</td>
                    <td className={clsx(tdClass, "font-semibold", row.profit < 0 ? "text-danger" : "text-ok")}>
                      {formatEGP(row.profit)}
                    </td>
                    <td className={tdClass}>{row.cost > 0 ? `${row.margin}%` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="مفيش طلبات اتسلمت في الشهر ده." />
        )}
      </Card>
      ) : null}

      {view === "expenses" ? (
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="border-transparent p-6 xl:col-span-7">
          <h2 className="mb-1 text-lg font-semibold">المصروفات حسب النوع</h2>
          <p className="mb-5 text-[13px] text-muted">إجمالي {formatEGP(expensesTotal)}</p>
          {categoryRows.length ? (
            <ul className="flex flex-col gap-4">
              {categoryRows.map((row) => (
                <li key={row.category}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="font-medium">{EXPENSE_LABELS[row.category as ExpenseCategory]}</span>
                    <span className="text-muted">
                      {formatEGP(row.total)} · {expensesTotal ? Math.round((row.total / expensesTotal) * 100) : 0}%
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-h-f1f3ff">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${(row.total / maxCategory) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="مفيش مصروفات متسجلة للشهر ده." description="سجّل الإيجار أو الخامات عشان الربح يطلع مظبوط." />
          )}

          {expenses.length ? (
            <ul className="mt-4 divide-y divide-line">
              {expenses.slice(0, 6).map((expense) => (
                <li key={expense.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {EXPENSE_LABELS[expense.category as ExpenseCategory] ?? expense.category}
                      <span className="ms-2 font-normal text-muted">{expense.note}</span>
                    </p>
                    <p className="text-[13px] text-h-98a2b3">{formatDateAr(expense.spent_on)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-semibold">{formatEGP(expense.amount)}</span>
                    <span className="no-print">
                      <ConfirmDelete
                        action={deleteExpense}
                        fields={{ expense_id: expense.id }}
                        ariaLabel="حذف المصروف"
                        title="حذف المصروف؟"
                        description={`هيتحذف مصروف ${EXPENSE_LABELS[expense.category as ExpenseCategory] ?? expense.category} بمبلغ ${formatEGP(expense.amount)} بتاريخ ${formatDateAr(expense.spent_on)}، وصافي الربح هيتعدل.`}
                        confirmLabel="نعم، احذف المصروف"
                      />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          {expenses.length > 6 ? (
            <details className="mt-2">
              <summary className="cursor-pointer py-2 text-[13px] font-medium text-brand">
                باقي المصروفات ({expenses.length - 6})
              </summary>
              <ul className="divide-y divide-line">
                {expenses.slice(6).map((expense) => (
                  <li key={expense.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {EXPENSE_LABELS[expense.category as ExpenseCategory] ?? expense.category}
                        <span className="ms-2 font-normal text-muted">{expense.note}</span>
                      </p>
                      <p className="text-[13px] text-h-98a2b3">{formatDateAr(expense.spent_on)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="font-semibold">{formatEGP(expense.amount)}</span>
                      <span className="no-print">
                        <ConfirmDelete
                          action={deleteExpense}
                          fields={{ expense_id: expense.id }}
                          ariaLabel="حذف المصروف"
                          title="حذف المصروف؟"
                          description={`هيتحذف مصروف ${EXPENSE_LABELS[expense.category as ExpenseCategory] ?? expense.category} بمبلغ ${formatEGP(expense.amount)}.`}
                          confirmLabel="نعم، احذف المصروف"
                        />
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </Card>

        <div className="no-print flex flex-col gap-4 xl:col-span-5">
        <Card className="border-transparent p-5">
          <h2 className="mb-3 text-base font-semibold">تسجيل مصروف</h2>
          <SubmitForm action={addExpense} submitLabel="حفظ" footerClassName="mt-3 flex justify-end" className="grid grid-cols-2 gap-3">
            <Field label="النوع">
              <select name="category" defaultValue="materials" className={inputClass}>
                {EXPENSE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {EXPENSE_LABELS[category]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="المبلغ">
              <input name="amount" inputMode="decimal" required className={inputClass} dir="ltr" placeholder="0" />
            </Field>
            <Field label="التاريخ">
              <DateField name="spent_on" defaultValue={today} required />
            </Field>
            <Field label="ملاحظة">
              <input name="note" dir="auto" maxLength={200} className={inputClass} placeholder="اختياري" />
            </Field>
          </SubmitForm>
        </Card>

        {!canRecurring ? (
          <FeatureLock feature="recurring_expenses" labName={ctx.lab.name} current={access.plan} isOwner />
        ) : (
        <Card className="border-transparent p-5">
          <h2 className="mb-1 text-base font-semibold">مصروفات متكررة</h2>
          <p className="mb-3 text-[13px] text-muted">إيجار أو مرتب يتسجل لوحده كل شهر.</p>
          {recurring.length ? (
            <ul className="mb-5 divide-y divide-line rounded-lg bg-h-f8f9fc px-4">
              {recurring.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {EXPENSE_LABELS[item.category as ExpenseCategory] ?? item.category}
                      {item.note ? <span className="ms-2 font-normal text-muted">{item.note}</span> : null}
                    </p>
                    <p className="text-[13px] text-h-98a2b3">كل شهر يوم {item.day_of_month}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-semibold">{formatEGP(Number(item.amount))}</span>
                    <ConfirmDelete
                      action={deleteRecurringExpense}
                      fields={{ recurring_id: item.id }}
                      ariaLabel="إيقاف المصروف المتكرر"
                      title="إيقاف المصروف المتكرر؟"
                      description={`هيتوقف تسجيل ${EXPENSE_LABELS[item.category as ExpenseCategory] ?? item.category} (${formatEGP(Number(item.amount))}) كل شهر. اللي اتسجل قبل كده هيفضل زي ما هو.`}
                      confirmLabel="نعم، أوقفه"
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          <SubmitForm action={addRecurringExpense} submitLabel="إضافة" footerClassName="mt-3 flex justify-end" className="grid grid-cols-2 gap-3">
            <Field label="النوع">
              <select name="category" defaultValue="rent" className={inputClass}>
                {EXPENSE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {EXPENSE_LABELS[category]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="المبلغ الشهري">
              <input name="amount" inputMode="decimal" required className={inputClass} dir="ltr" placeholder="0" />
            </Field>
            <Field label="يوم الشهر">
              <input name="day_of_month" type="number" min={1} max={28} defaultValue={1} required className={inputClass} dir="ltr" />
            </Field>
            <Field label="ملاحظة">
              <input name="note" dir="auto" maxLength={200} className={inputClass} placeholder="اختياري" />
            </Field>
          </SubmitForm>
        </Card>
        )}
        </div>
      </div>
      ) : null}
    </div>
  );
}

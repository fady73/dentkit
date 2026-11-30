import { round2 } from "@/lib/domain/billing";
import { addMonths, monthKeyOf } from "@/lib/domain/dates";

export const EXPENSE_CATEGORIES = ["materials", "salaries", "rent", "utilities", "equipment", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
  materials: "خامات",
  salaries: "مرتبات",
  rent: "إيجار",
  utilities: "كهرباء ومياه وإنترنت",
  equipment: "معدات وصيانة",
  other: "أخرى",
};

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return typeof value === "string" && (EXPENSE_CATEGORIES as readonly string[]).includes(value);
}

export function totalsByCategory(rows: readonly { category: string; amount: number }[]): Record<ExpenseCategory, number> {
  const totals = Object.fromEntries(EXPENSE_CATEGORIES.map((category) => [category, 0])) as Record<ExpenseCategory, number>;
  for (const row of rows) {
    if (isExpenseCategory(row.category)) totals[row.category] = round2(totals[row.category] + row.amount);
  }
  return totals;
}

// الربح = المحصّل - المصروفات (نقدي)، والمفوتر - المصروفات (على أساس الفواتير)
export function profitSummary(input: { billed: number; collected: number; expenses: number }) {
  return {
    cashProfit: round2(input.collected - input.expenses),
    billedProfit: round2(input.billed - input.expenses),
  };
}

export type TrendPoint = { month: string; billed: number; collected: number; expenses: number; profit: number };

// آخر N شهور (الأقدم أولاً) بالإيراد والمحصّل والمصروفات والربح النقدي
export function buildTrend(input: {
  endMonth: string;
  count: number;
  orders: readonly { deliveredOn: string; price: number }[];
  payments: readonly { paidOn: string; amount: number }[];
  expenses: readonly { spentOn: string; amount: number }[];
}): TrendPoint[] {
  const months = Array.from({ length: input.count }, (_, index) => addMonths(input.endMonth, index - (input.count - 1)));
  const points = new Map<string, TrendPoint>(
    months.map((month) => [month, { month, billed: 0, collected: 0, expenses: 0, profit: 0 }]),
  );
  for (const row of input.orders) {
    const point = points.get(monthKeyOf(row.deliveredOn));
    if (point) point.billed = round2(point.billed + row.price);
  }
  for (const row of input.payments) {
    const point = points.get(monthKeyOf(row.paidOn));
    if (point) point.collected = round2(point.collected + row.amount);
  }
  for (const row of input.expenses) {
    const point = points.get(monthKeyOf(row.spentOn));
    if (point) point.expenses = round2(point.expenses + row.amount);
  }
  for (const point of points.values()) point.profit = round2(point.collected - point.expenses);
  return months.map((month) => points.get(month)!);
}

// المصروفات المتكررة المستحقة: كل شهر من آخر شهر اتسجل (أو شهر البداية) لحد النهارده،
// وبس لو يوم الشهر المحدد وصل.
export function recurringDue(
  rule: { startMonth: string; lastAppliedMonth: string | null; dayOfMonth: number },
  today: string,
): { month: string; spentOn: string }[] {
  const due: { month: string; spentOn: string }[] = [];
  const currentMonth = monthKeyOf(today);
  let month = rule.lastAppliedMonth ? addMonths(rule.lastAppliedMonth, 1) : rule.startMonth;
  for (let i = 0; i < 36 && month <= currentMonth; i++) {
    const spentOn = `${month}-${String(rule.dayOfMonth).padStart(2, "0")}`;
    if (spentOn > today) break;
    due.push({ month, spentOn });
    month = addMonths(month, 1);
  }
  return due;
}

export type ProcedureProfit = {
  code: string;
  count: number;
  revenue: number;
  cost: number;
  profit: number;
  /** نسبة هامش الربح من الإيراد */
  margin: number;
};

// ربح كل تركيبة: الإيراد - تكلفة الخامات (الأربح أولاً)
export function profitByProcedure(rows: readonly { code: string; price: number; cost: number }[]): ProcedureProfit[] {
  const map = new Map<string, ProcedureProfit>();
  for (const row of rows) {
    const item = map.get(row.code) ?? { code: row.code, count: 0, revenue: 0, cost: 0, profit: 0, margin: 0 };
    item.count += 1;
    item.revenue = round2(item.revenue + row.price);
    item.cost = round2(item.cost + row.cost);
    map.set(row.code, item);
  }
  return [...map.values()]
    .map((item) => {
      const profit = round2(item.revenue - item.cost);
      return { ...item, profit, margin: item.revenue > 0 ? Math.round((profit / item.revenue) * 100) : 0 };
    })
    .sort((a, b) => b.profit - a.profit);
}

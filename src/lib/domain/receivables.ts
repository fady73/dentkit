import { round2 } from "@/lib/domain/billing";

export type Receivable = {
  billed: number;
  paid: number;
  /** المستحق الإجمالي (موجب = على الدكتور، سالب = دفع زيادة) */
  balance: number;
  /** الباقي من فواتير الشهر الحالي */
  current: number;
  /** الباقي من الشهر اللي قبله */
  previous: number;
  /** الباقي من شهرين أو أكتر */
  older: number;
  /** أقدم شهر لسه عليه باقي (YYYY-MM) */
  oldestUnpaidMonth: string | null;
  /** عدد الشهور اللي فاتت على أقدم باقي (0 = الشهر الحالي بس) */
  monthsOverdue: number;
  lastPaymentOn: string | null;
};

function monthIndex(key: string): number {
  const [year, month] = key.split("-").map(Number);
  return year * 12 + (month - 1);
}

// حساب جاري للدكتور: كل الدفعات بتتخصم من أقدم فاتورة الأول (FIFO)
// فنعرف بالظبط أنهي شهور لسه ما اتسددتش.
export function computeReceivable(input: {
  orders: readonly { price: number; deliveredOn: string }[];
  payments: readonly { amount: number; paidOn: string }[];
  currentMonth: string;
}): Receivable {
  const billedByMonth = new Map<string, number>();
  for (const order of input.orders) {
    const key = order.deliveredOn.slice(0, 7);
    billedByMonth.set(key, round2((billedByMonth.get(key) ?? 0) + order.price));
  }

  const billed = round2([...billedByMonth.values()].reduce((total, value) => total + value, 0));
  const paid = round2(input.payments.reduce((total, payment) => total + payment.amount, 0));
  const lastPaymentOn = input.payments.map((payment) => payment.paidOn).sort().at(-1) ?? null;

  let credit = paid;
  let current = 0;
  let previous = 0;
  let older = 0;
  let oldestUnpaidMonth: string | null = null;
  const nowIndex = monthIndex(input.currentMonth);

  for (const key of [...billedByMonth.keys()].sort()) {
    const due = billedByMonth.get(key) ?? 0;
    const applied = Math.min(due, credit);
    credit = round2(credit - applied);
    const unpaid = round2(due - applied);
    if (unpaid <= 0) continue;

    oldestUnpaidMonth ??= key;
    const age = nowIndex - monthIndex(key);
    if (age <= 0) current = round2(current + unpaid);
    else if (age === 1) previous = round2(previous + unpaid);
    else older = round2(older + unpaid);
  }

  return {
    billed,
    paid,
    balance: round2(billed - paid),
    current,
    previous,
    older,
    oldestUnpaidMonth,
    monthsOverdue: oldestUnpaidMonth ? Math.max(0, nowIndex - monthIndex(oldestUnpaidMonth)) : 0,
    lastPaymentOn,
  };
}

export type MonthStatement = {
  /** رصيد أول الشهر (كل اللي قبله). موجب = عليه، سالب = له رصيد */
  opening: number;
  /** شغل الشهر (الطلبات اللي اتسلمت فيه) */
  billed: number;
  /** الدفعات في الشهر (صافي أي رد مبلغ) */
  paid: number;
  /** رصيد آخر الشهر = الأول + الشغل - المدفوع. الرصيد الدائن بيتخصم هنا من فاتورة الشهر. */
  closing: number;
};

// كشف شهر: الرصيد المرحّل من الشهور اللي فاتت (دائن أو مدين) + شغل الشهر - مدفوعات الشهر.
// الطلبات والدفعات اللي بعد الشهر مش بتدخل.
export function computeMonthStatement(input: {
  orders: readonly { price: number; deliveredOn: string }[];
  payments: readonly { amount: number; paidOn: string }[];
  month: string;
}): MonthStatement {
  const start = `${input.month}-01`;
  let openingBilled = 0;
  let openingPaid = 0;
  let billed = 0;
  let paid = 0;
  for (const order of input.orders) {
    if (order.deliveredOn < start) openingBilled += order.price;
    else if (order.deliveredOn.slice(0, 7) === input.month) billed += order.price;
  }
  for (const payment of input.payments) {
    if (payment.paidOn < start) openingPaid += payment.amount;
    else if (payment.paidOn.slice(0, 7) === input.month) paid += payment.amount;
  }
  const opening = round2(openingBilled - openingPaid);
  billed = round2(billed);
  paid = round2(paid);
  return { opening, billed, paid, closing: round2(opening + billed - paid) };
}

export type ReceivableStatus = "settled" | "due" | "overdue";

export function receivableStatus(receivable: Receivable): ReceivableStatus {
  if (receivable.balance <= 0) return "settled";
  return receivable.monthsOverdue >= 1 ? "overdue" : "due";
}

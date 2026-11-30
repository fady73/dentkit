import { formatEGP, round2 } from "@/lib/domain/billing";

// رصيد الدكتور عند المعمل = كل الفواتير (الطلبات المسلّمة) - كل الدفعات (ناقص أي رد مبلغ).
// موجب = عليه، سالب = له رصيد (دفع أكتر من المستحق)، صفر = خالص.
// ده المكان الوحيد اللي بيحوّل الرقم لنص ولون، وكل الصفحات والرسائل بتستخدمه.

export type BalanceKind = "owes" | "credit" | "settled";
export type BalancePerspective = "lab" | "doctor";

/** أقل من نص قرش بنعتبره صفر (فروق التقريب) */
export const BALANCE_EPSILON = 0.005;

export type BalanceView = {
  kind: BalanceKind;
  /** القيمة المطلقة */
  amount: number;
  /** "عليه 500 ج.م" / "له رصيد 200 ج.م" / "خالص" */
  text: string;
  /** الكلمة بس من غير المبلغ: "عليه" / "له رصيد" / "خالص" */
  label: string;
  tone: "danger" | "ok" | "muted";
  /** لون النص (Tailwind) */
  textClass: string;
  /** شكل الـ badge (خلفية + لون) */
  badgeClass: string;
};

const LABELS: Record<BalancePerspective, Record<BalanceKind, string>> = {
  lab: { owes: "عليه", credit: "له رصيد", settled: "خالص" },
  doctor: { owes: "عليك", credit: "ليك رصيد", settled: "خالص" },
};

export function balanceKind(balance: number): BalanceKind {
  const value = round2(balance);
  if (Math.abs(value) < BALANCE_EPSILON) return "settled";
  return value > 0 ? "owes" : "credit";
}

export function formatBalance(balance: number, perspective: BalancePerspective = "lab"): BalanceView {
  const kind = balanceKind(balance);
  const amount = kind === "settled" ? 0 : Math.abs(round2(balance));
  const label = LABELS[perspective][kind];
  const style =
    kind === "owes"
      ? { tone: "danger" as const, textClass: "text-danger", badgeClass: "bg-h-fef3f2 text-danger" }
      : kind === "credit"
        ? { tone: "ok" as const, textClass: "text-ok", badgeClass: "bg-h-ecfdf3 text-ok" }
        : { tone: "muted" as const, textClass: "text-muted", badgeClass: "bg-page text-muted" };
  return {
    kind,
    amount,
    label,
    text: kind === "settled" ? label : `${label} ${formatEGP(amount)}`,
    ...style,
  };
}

/** المستحق الفعلي على الدكتور (مش بيقل عن صفر) */
export function amountDue(balance: number): number {
  return Math.max(round2(balance), 0);
}

/** الرصيد الدائن اللي ينفع يتردّ للدكتور */
export function creditOf(balance: number): number {
  return Math.max(round2(-balance), 0);
}

export type Overpayment = {
  /** المستحق وقت الدفع */
  due: number;
  /** الزيادة عن المستحق (صفر لو المبلغ أقل أو مساوي) */
  excess: number;
  exceeds: boolean;
  /** الرصيد بعد الدفعة (موجب = لسه عليه، سالب = له رصيد) */
  balanceAfter: number;
};

/** مقارنة مبلغ بالمستحق. الرقم بيتحسب من الرصيد اللي السيرفر حسبه، مش من أي حاجة جاية من الفورم. */
export function overpaymentOf(amount: number, balance: number): Overpayment {
  const due = amountDue(balance);
  const excess = Math.max(round2(amount - due), 0);
  return { due, excess, exceeds: excess >= BALANCE_EPSILON, balanceAfter: round2(balance - amount) };
}

/** رد مبلغ للدكتور: لازم يكون له رصيد، والمبلغ مايزيدش عليه */
export function validateRefund(
  amount: number,
  balance: number,
): { ok: true } | { ok: false; reason: "no_credit" | "exceeds_credit" | "bad_amount"; credit: number } {
  const credit = creditOf(balance);
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, reason: "bad_amount", credit };
  if (credit <= 0) return { ok: false, reason: "no_credit", credit };
  if (amount > credit + BALANCE_EPSILON) return { ok: false, reason: "exceeds_credit", credit };
  return { ok: true };
}

/** الدفعة بتتسجّل بإشارة سالبة لو رد مبلغ (kind = refund) */
export function signedPaymentAmount(kind: "payment" | "refund", amount: number): number {
  return kind === "refund" ? -Math.abs(amount) : Math.abs(amount);
}

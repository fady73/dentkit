// الحساب: قيمة الشهر = مجموع الطلبات اللي اتسلمت فيه (من غير الملغي).
// المدفوع = دفعات الشهر. الباقي = القيمة - المدفوع.

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function formatEGP(amount: number): string {
  return `${numberFormat.format(amount)} ج.م`;
}

/** السعر اللي بيتعرض لما نوع الشغل ملوش سعر (0 أو فاضي) بدل "0 ج.م" */
export const NO_PRICE_LABEL = "مفيش سعر";

/** السعر صفر أو فاضي = مفيش سعر متحدد. أي رقم موجب هو السعر. */
export function effectivePrice(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/** عرض السعر: "1,500 ج.م" أو "مفيش سعر" لو صفر/فاضي */
export function priceLabel(value: number | string | null | undefined): string {
  const amount = effectivePrice(value);
  return amount === null ? NO_PRICE_LABEL : formatEGP(amount);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function sum(values: readonly number[]): number {
  return round2(values.reduce((total, value) => total + value, 0));
}

export function remaining(billed: number, paid: number): number {
  return round2(billed - paid);
}

export function invoiceNumber(year: number, month: number, doctorNumber: number): string {
  return `INV-${year}-${String(month).padStart(2, "0")}-${String(doctorNumber).padStart(3, "0")}`;
}

export type DoctorMonth = {
  deliveredCount: number;
  billed: number;
  paid: number;
  remaining: number;
};

export function summarizeDoctorMonth(input: {
  prices: readonly number[];
  payments: readonly number[];
}): DoctorMonth {
  const billed = sum(input.prices);
  const paid = sum(input.payments);
  return {
    deliveredCount: input.prices.length,
    billed,
    paid,
    remaining: remaining(billed, paid),
  };
}

// الدفعة اللي أكبر من الباقي تحذير مش منع
export function paymentExceedsRemaining(amount: number, remainingAmount: number): boolean {
  return amount > Math.max(remainingAmount, 0);
}

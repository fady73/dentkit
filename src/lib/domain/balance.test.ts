import { describe, expect, it } from "vitest";
import {
  amountDue,
  balanceKind,
  creditOf,
  formatBalance,
  overpaymentOf,
  signedPaymentAmount,
  validateRefund,
} from "./balance";
import { computeMonthStatement, computeReceivable } from "./receivables";

describe("formatBalance", () => {
  it("عليه بالأحمر", () => {
    const view = formatBalance(500);
    expect(view.kind).toBe("owes");
    expect(view.text).toBe("عليه 500 ج.م");
    expect(view.tone).toBe("danger");
    expect(view.textClass).toBe("text-danger");
  });

  it("له رصيد بالأخضر", () => {
    const view = formatBalance(-250);
    expect(view.kind).toBe("credit");
    expect(view.text).toBe("له رصيد 250 ج.م");
    expect(view.amount).toBe(250);
    expect(view.tone).toBe("ok");
  });

  it("خالص (وفروق التقريب كمان)", () => {
    for (const value of [0, 0.001, -0.004, 1e-9]) {
      const view = formatBalance(value);
      expect(view.kind).toBe("settled");
      expect(view.text).toBe("خالص");
      expect(view.amount).toBe(0);
    }
    expect(balanceKind(0.01)).toBe("owes");
  });

  it("صيغة الدكتور", () => {
    expect(formatBalance(500, "doctor").text).toBe("عليك 500 ج.م");
    expect(formatBalance(-200, "doctor").text).toBe("ليك رصيد 200 ج.م");
    expect(formatBalance(0, "doctor").text).toBe("خالص");
  });

  it("المستحق والرصيد الدائن", () => {
    expect(amountDue(-300)).toBe(0);
    expect(amountDue(300)).toBe(300);
    expect(creditOf(-300)).toBe(300);
    expect(creditOf(300)).toBe(0);
  });
});

describe("overpaymentOf (دفع أقل / مساوي / أكبر / مستحق صفر)", () => {
  it("أقل من المستحق: مفيش زيادة", () => {
    expect(overpaymentOf(300, 1000)).toEqual({ due: 1000, excess: 0, exceeds: false, balanceAfter: 700 });
  });

  it("مساوي للمستحق: خالص", () => {
    const result = overpaymentOf(1000, 1000);
    expect(result.exceeds).toBe(false);
    expect(result.excess).toBe(0);
    expect(result.balanceAfter).toBe(0);
  });

  it("أكبر من المستحق: الزيادة رصيد للدكتور", () => {
    const result = overpaymentOf(1600, 1000);
    expect(result).toEqual({ due: 1000, excess: 600, exceeds: true, balanceAfter: -600 });
    expect(formatBalance(result.balanceAfter).text).toBe("له رصيد 600 ج.م");
  });

  it("مستحق صفر: أي مبلغ دفعة مقدمة", () => {
    const result = overpaymentOf(500, 0);
    expect(result.due).toBe(0);
    expect(result.excess).toBe(500);
    expect(result.exceeds).toBe(true);
    expect(result.balanceAfter).toBe(-500);
  });

  it("دكتور ليه رصيد أصلًا: المستحق صفر والمبلغ كله زيادة", () => {
    const result = overpaymentOf(100, -400);
    expect(result.due).toBe(0);
    expect(result.excess).toBe(100);
    expect(result.balanceAfter).toBe(-500);
  });

  it("فروق الكسور ما بتعملش تحذير", () => {
    expect(overpaymentOf(100.004, 100).exceeds).toBe(false);
    expect(overpaymentOf(100.01, 100).exceeds).toBe(true);
  });
});

describe("الرصيد الدائن بيتخصم من فاتورة جديدة", () => {
  const orders = [
    { price: 1000, deliveredOn: "2026-10-10" },
    { price: 800, deliveredOn: "2026-11-05" },
  ];

  it("دفع 1600 على فاتورة أكتوبر 1000: رصيد 600 بيتخصم من نوفمبر", () => {
    const payments = [{ amount: 1600, paidOn: "2026-10-20" }];
    const october = computeMonthStatement({ orders, payments, month: "2026-10" });
    expect(october).toEqual({ opening: 0, billed: 1000, paid: 1600, closing: -600 });

    const november = computeMonthStatement({ orders, payments, month: "2026-11" });
    expect(november.opening).toBe(-600);
    expect(november.billed).toBe(800);
    expect(november.closing).toBe(200);
    expect(formatBalance(november.opening).text).toBe("له رصيد 600 ج.م");

    expect(computeReceivable({ orders, payments, currentMonth: "2026-11" }).balance).toBe(200);
  });

  it("الرصيد أكبر من فاتورة الشهر الجاي: يفضل له رصيد", () => {
    const payments = [{ amount: 3000, paidOn: "2026-10-20" }];
    const november = computeMonthStatement({ orders, payments, month: "2026-11" });
    expect(november.closing).toBe(-1200);
    expect(formatBalance(november.closing).kind).toBe("credit");
  });

  it("دكتور عليه رصيد مدين من شهر فات", () => {
    const november = computeMonthStatement({ orders, payments: [], month: "2026-11" });
    expect(november.opening).toBe(1000);
    expect(november.closing).toBe(1800);
  });

  it("الطلبات والدفعات بعد الشهر ما بتدخلش", () => {
    const statement = computeMonthStatement({
      orders: [...orders, { price: 500, deliveredOn: "2026-12-02" }],
      payments: [{ amount: 100, paidOn: "2026-12-03" }],
      month: "2026-11",
    });
    expect(statement).toEqual({ opening: 1000, billed: 800, paid: 0, closing: 1800 });
  });
});

describe("رد مبلغ (refund)", () => {
  it("بيتسجّل بإشارة سالبة ويرجّع الرصيد الدائن لصفر", () => {
    const orders = [{ price: 1000, deliveredOn: "2026-10-10" }];
    const payments = [
      { amount: 1600, paidOn: "2026-10-20" },
      { amount: signedPaymentAmount("refund", 600), paidOn: "2026-10-25" },
    ];
    expect(signedPaymentAmount("refund", 600)).toBe(-600);
    expect(signedPaymentAmount("payment", 600)).toBe(600);
    const balance = computeReceivable({ orders, payments, currentMonth: "2026-10" }).balance;
    expect(balance).toBe(0);
    expect(formatBalance(balance).text).toBe("خالص");
  });

  it("رد جزء من الرصيد", () => {
    const payments = [
      { amount: 1000, paidOn: "2026-10-20" },
      { amount: -400, paidOn: "2026-10-22" },
    ];
    const balance = computeReceivable({ orders: [], payments, currentMonth: "2026-10" }).balance;
    expect(balance).toBe(-600);
    expect(formatBalance(balance).text).toBe("له رصيد 600 ج.م");
  });

  it("validateRefund: مايتعدّاش الرصيد، ولازم يكون فيه رصيد", () => {
    expect(validateRefund(200, -600)).toEqual({ ok: true });
    expect(validateRefund(600, -600)).toEqual({ ok: true });
    expect(validateRefund(601, -600)).toEqual({ ok: false, reason: "exceeds_credit", credit: 600 });
    expect(validateRefund(50, 300)).toEqual({ ok: false, reason: "no_credit", credit: 0 });
    expect(validateRefund(50, 0)).toEqual({ ok: false, reason: "no_credit", credit: 0 });
    expect(validateRefund(0, -600).ok).toBe(false);
    expect(validateRefund(-5, -600).ok).toBe(false);
    expect(validateRefund(Number.NaN, -600).ok).toBe(false);
  });
});

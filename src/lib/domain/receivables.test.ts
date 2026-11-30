import { describe, expect, it } from "vitest";
import { computeReceivable, receivableStatus } from "./receivables";

const base = { currentMonth: "2026-11" };

describe("المستحقات على الدكتور", () => {
  it("دكتور مسدّد بالكامل", () => {
    const result = computeReceivable({
      ...base,
      orders: [{ price: 1000, deliveredOn: "2026-10-05" }],
      payments: [{ amount: 1000, paidOn: "2026-10-20" }],
    });
    expect(result.balance).toBe(0);
    expect(result.monthsOverdue).toBe(0);
    expect(receivableStatus(result)).toBe("settled");
  });

  it("الدفعات بتتخصم من أقدم فاتورة الأول", () => {
    const result = computeReceivable({
      ...base,
      orders: [
        { price: 1000, deliveredOn: "2026-08-10" },
        { price: 2000, deliveredOn: "2026-10-10" },
        { price: 500, deliveredOn: "2026-11-02" },
      ],
      payments: [{ amount: 1500, paidOn: "2026-10-25" }],
    });
    // أغسطس اتسدد كله، وأكتوبر اتسدد منه 500
    expect(result.older).toBe(0);
    expect(result.previous).toBe(1500);
    expect(result.current).toBe(500);
    expect(result.balance).toBe(2000);
    expect(result.oldestUnpaidMonth).toBe("2026-10");
    expect(result.monthsOverdue).toBe(1);
    expect(receivableStatus(result)).toBe("overdue");
    expect(result.lastPaymentOn).toBe("2026-10-25");
  });

  it("باقي الشهر الحالي بس = مستحق مش متأخر", () => {
    const result = computeReceivable({
      ...base,
      orders: [{ price: 700, deliveredOn: "2026-11-03" }],
      payments: [],
    });
    expect(result.current).toBe(700);
    expect(result.monthsOverdue).toBe(0);
    expect(receivableStatus(result)).toBe("due");
  });

  it("باقي أقدم من شهرين بيتحسب في الأقدم", () => {
    const result = computeReceivable({
      ...base,
      orders: [{ price: 300, deliveredOn: "2026-07-15" }],
      payments: [],
    });
    expect(result.older).toBe(300);
    expect(result.monthsOverdue).toBe(4);
  });

  it("دفع زيادة بيطلع رصيد سالب", () => {
    const result = computeReceivable({
      ...base,
      orders: [{ price: 100, deliveredOn: "2026-11-01" }],
      payments: [{ amount: 250, paidOn: "2026-11-02" }],
    });
    expect(result.balance).toBe(-150);
    expect(receivableStatus(result)).toBe("settled");
  });
});

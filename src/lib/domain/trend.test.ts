import { describe, expect, it } from "vitest";
import { buildTrend, profitByProcedure, recurringDue } from "./expenses";

describe("اتجاه آخر شهور", () => {
  it("بيجمع الإيراد والمحصّل والمصروفات لكل شهر ويحسب الربح", () => {
    const points = buildTrend({
      endMonth: "2026-11",
      count: 3,
      orders: [
        { deliveredOn: "2026-09-10", price: 1000 },
        { deliveredOn: "2026-11-02", price: 500 },
        { deliveredOn: "2026-01-02", price: 9999 },
      ],
      payments: [
        { paidOn: "2026-09-20", amount: 800 },
        { paidOn: "2026-11-05", amount: 300 },
      ],
      expenses: [
        { spentOn: "2026-09-01", amount: 200 },
        { spentOn: "2026-10-01", amount: 100 },
      ],
    });
    expect(points.map((p) => p.month)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(points[0]).toEqual({ month: "2026-09", billed: 1000, collected: 800, expenses: 200, profit: 600 });
    expect(points[1]).toEqual({ month: "2026-10", billed: 0, collected: 0, expenses: 100, profit: -100 });
    expect(points[2].billed).toBe(500);
  });
});

describe("المصروفات المتكررة", () => {
  it("بيسجل كل الشهور الفايتة لحد النهارده", () => {
    const due = recurringDue({ startMonth: "2026-09", lastAppliedMonth: null, dayOfMonth: 1 }, "2026-11-25");
    expect(due.map((d) => d.spentOn)).toEqual(["2026-09-01", "2026-10-01", "2026-11-01"]);
  });

  it("بيكمل من بعد آخر شهر اتسجل", () => {
    const due = recurringDue({ startMonth: "2026-01", lastAppliedMonth: "2026-10", dayOfMonth: 1 }, "2026-11-25");
    expect(due.map((d) => d.month)).toEqual(["2026-11"]);
  });

  it("ما بيسجلش الشهر الحالي قبل يومه", () => {
    const due = recurringDue({ startMonth: "2026-11", lastAppliedMonth: null, dayOfMonth: 28 }, "2026-11-25");
    expect(due).toEqual([]);
  });
});

describe("ربح كل تركيبة", () => {
  it("بيحسب الربح والهامش ويرتب الأربح أولاً", () => {
    const rows = profitByProcedure([
      { code: "crown", price: 1000, cost: 400 },
      { code: "crown", price: 1000, cost: 300 },
      { code: "veneer", price: 500, cost: 100 },
    ]);
    expect(rows[0]).toMatchObject({ code: "crown", count: 2, revenue: 2000, cost: 700, profit: 1300, margin: 65 });
    expect(rows[1]).toMatchObject({ code: "veneer", profit: 400, margin: 80 });
  });
});

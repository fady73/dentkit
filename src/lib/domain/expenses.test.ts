import { describe, expect, it } from "vitest";
import { isExpenseCategory, profitSummary, totalsByCategory } from "./expenses";

describe("مصروفات المعمل", () => {
  it("يجمّع المصروفات حسب البند", () => {
    const totals = totalsByCategory([
      { category: "materials", amount: 100.1 },
      { category: "materials", amount: 200.2 },
      { category: "rent", amount: 3000 },
      { category: "unknown", amount: 999 },
    ]);
    expect(totals.materials).toBe(300.3);
    expect(totals.rent).toBe(3000);
    expect(totals.salaries).toBe(0);
  });

  it("بيحسب الربح النقدي وعلى أساس الفواتير", () => {
    expect(profitSummary({ billed: 10000, collected: 6000, expenses: 4000 })).toEqual({
      cashProfit: 2000,
      billedProfit: 6000,
    });
    expect(profitSummary({ billed: 0, collected: 0, expenses: 500 }).cashProfit).toBe(-500);
  });

  it("بيتحقق من اسم البند", () => {
    expect(isExpenseCategory("rent")).toBe(true);
    expect(isExpenseCategory("food")).toBe(false);
  });
});

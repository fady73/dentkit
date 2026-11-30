import { describe, expect, it } from "vitest";
import { allocateOrderPayments, type AllocOrder } from "./allocation";

const order = (id: string, number: number, price: number, deliveredOn: string | null): AllocOrder => ({
  id,
  number,
  price,
  delivered: deliveredOn !== null,
  deliveredOn,
});

describe("توزيع الدفعات على الطلبات", () => {
  it("دفعة عامة بتتوزع على أقدم طلب الأول", () => {
    const result = allocateOrderPayments(
      [order("a", 1, 500, "2026-10-01"), order("b", 2, 600, "2026-10-05")],
      [{ amount: 800, orderId: null }],
    );
    expect(result.byOrder.a).toEqual({ paid: 500, remaining: 0 });
    expect(result.byOrder.b).toEqual({ paid: 300, remaining: 300 });
    expect(result.credit).toBe(0);
  });

  it("الدفعة المربوطة بطلب بتتخصم منه مش من الأقدم", () => {
    const result = allocateOrderPayments(
      [order("a", 1, 500, "2026-10-01"), order("b", 2, 600, "2026-10-05")],
      [{ amount: 600, orderId: "b" }],
    );
    expect(result.byOrder.a).toEqual({ paid: 0, remaining: 500 });
    expect(result.byOrder.b).toEqual({ paid: 600, remaining: 0 });
  });

  it("الدفعة المربوطة والعامة مع بعض", () => {
    const result = allocateOrderPayments(
      [order("a", 1, 500, "2026-10-01"), order("b", 2, 600, "2026-10-05")],
      [
        { amount: 600, orderId: "b" },
        { amount: 200, orderId: null },
      ],
    );
    expect(result.byOrder.a).toEqual({ paid: 200, remaining: 300 });
    expect(result.byOrder.b).toEqual({ paid: 600, remaining: 0 });
  });

  it("الزيادة على سعر الطلب بتتحول لرصيد وبتروح لأقدم طلب", () => {
    const result = allocateOrderPayments(
      [order("a", 1, 500, "2026-10-01"), order("b", 2, 300, "2026-10-05")],
      [{ amount: 400, orderId: "b" }],
    );
    expect(result.byOrder.b).toEqual({ paid: 300, remaining: 0 });
    expect(result.byOrder.a).toEqual({ paid: 100, remaining: 400 });
  });

  it("الطلب اللي لسه ما اتسلمش بياخد الدفع المربوط بيه بس", () => {
    const result = allocateOrderPayments(
      [order("a", 1, 500, null), order("b", 2, 300, "2026-10-05")],
      [
        { amount: 100, orderId: "a" },
        { amount: 200, orderId: null },
      ],
    );
    expect(result.byOrder.a).toEqual({ paid: 100, remaining: 400 });
    expect(result.byOrder.b).toEqual({ paid: 200, remaining: 100 });
  });

  it("الدفع الزيادة بيبقى رصيد للدكتور", () => {
    const result = allocateOrderPayments([order("a", 1, 500, "2026-10-01")], [{ amount: 700, orderId: null }]);
    expect(result.byOrder.a).toEqual({ paid: 500, remaining: 0 });
    expect(result.credit).toBe(200);
  });
});

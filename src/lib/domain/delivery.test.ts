import { describe, expect, it } from "vitest";
import { deliveryLabel } from "./delivery";

const today = "2026-11-30";

describe("deliveryLabel", () => {
  it("المتسلم بيعرض يوم التسليم الفعلي مش الميعاد اللي جاي", () => {
    const label = deliveryLabel({ status: "delivered", dueDate: "2026-12-10", deliveredOn: "2026-11-20", today });
    expect(label.delivered).toBe(true);
    expect(label.text.startsWith("اتسلم يوم")).toBe(true);
    expect(label.text).not.toContain("10");
  });

  it("اتسلم النهارده وأمس", () => {
    expect(deliveryLabel({ status: "delivered", dueDate: "2026-12-10", deliveredOn: today, today }).text).toBe("اتسلم النهارده");
    expect(deliveryLabel({ status: "delivered", dueDate: "2026-12-10", deliveredOn: "2026-11-29", today }).text).toBe("اتسلم أمس");
  });

  it("متسلم من غير تاريخ (قبل الـ migration) بيقول اتسلم بس", () => {
    expect(deliveryLabel({ status: "delivered", dueDate: "2026-12-10", deliveredOn: null, today })).toEqual({
      text: "اتسلم",
      delivered: true,
    });
  });

  it("غير المتسلم بيعرض الميعاد المتوقع", () => {
    expect(deliveryLabel({ status: "ready", dueDate: "2026-12-01", deliveredOn: null, today })).toEqual({
      text: "بكرة",
      delivered: false,
    });
  });
});

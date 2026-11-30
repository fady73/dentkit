import { describe, expect, it } from "vitest";
import {
  monthBalanceMessage,
  orderReadyMessage,
  orderReceivedMessage,
  withLabSignature,
} from "./messages";

describe("رسائل الواتساب", () => {
  it("تأكيد الاستلام", () => {
    expect(
      orderReceivedMessage({ number: "A-1042", procedure: "تاج زركونيا", dueDate: "2026-11-26" }),
    ).toBe("تم استلام طلب A-1042، تاج زركونيا، التسليم 26 نوفمبر 2026.");
  });

  it("الطلب جاهز", () => {
    expect(orderReadyMessage({ number: "A-1042" })).toBe("طلب A-1042 جاهز للاستلام.");
  });

  it("الطلب الجاهز يذكر اسم المريض", () => {
    expect(orderReadyMessage({ number: "A-1042", patient: "أحمد محمد" })).toBe(
      "طلب A-1042، المريض أحمد محمد، جاهز للاستلام.",
    );
  });

  it("الرسالة تاخد لينك الدكتور", () => {
    expect(orderReadyMessage({ number: "A-1042", url: "https://dentkit.app/d/abc/orders/1" })).toBe(
      "طلب A-1042 جاهز للاستلام.\nhttps://dentkit.app/d/abc/orders/1",
    );
  });

  it("رصيد الشهر", () => {
    expect(monthBalanceMessage({ monthLabel: "نوفمبر 2026", remaining: 7400 })).toBe(
      "فاتورة نوفمبر 2026: الباقي 7,400 ج.م.",
    );
  });

  it("رصيد الشهر لما الدكتور له رصيد أو خالص", () => {
    const credit = monthBalanceMessage({ monthLabel: "نوفمبر 2026", remaining: -500 });
    expect(credit).toContain("ليك رصيد");
    expect(credit).toContain("500");
    expect(credit).not.toContain("الباقي");
    expect(monthBalanceMessage({ monthLabel: "نوفمبر 2026", remaining: 0 })).toContain("خالص");
  });

  it("توقيع المعمل", () => {
    expect(withLabSignature("مرحبا", "معمل فادي")).toBe("مرحبا\n— معمل فادي");
  });
});

import { describe, expect, it } from "vitest";
import {
  formatEGP,
  invoiceNumber,
  paymentExceedsRemaining,
  remaining,
  summarizeDoctorMonth,
} from "./billing";

describe("billing", () => {
  it("تنسيق الجنيه", () => {
    expect(formatEGP(1800)).toBe("1,800 ج.م");
    expect(formatEGP(12400)).toBe("12,400 ج.م");
    expect(formatEGP(0)).toBe("0 ج.م");
    expect(formatEGP(1800.5)).toBe("1,800.5 ج.م");
  });

  it("رقم الفاتورة", () => {
    expect(invoiceNumber(2026, 11, 14)).toBe("INV-2026-11-014");
    expect(invoiceNumber(2026, 1, 2)).toBe("INV-2026-01-002");
  });

  it("ملخص شهر الدكتور", () => {
    const month = summarizeDoctorMonth({ prices: [1800, 2200, 8400], payments: [5000] });
    expect(month).toEqual({ deliveredCount: 3, billed: 12400, paid: 5000, remaining: 7400 });
  });

  it("شهر بلا طلبات", () => {
    expect(summarizeDoctorMonth({ prices: [], payments: [] })).toEqual({
      deliveredCount: 0,
      billed: 0,
      paid: 0,
      remaining: 0,
    });
  });

  it("إعادة تصنيع بسعر صفر ما بتغيّرش الإجمالي", () => {
    expect(summarizeDoctorMonth({ prices: [1800, 0], payments: [] }).billed).toBe(1800);
  });

  it("حساب الكسور من غير أخطاء الفاصلة", () => {
    expect(remaining(0.3, 0.1)).toBe(0.2);
  });

  it("تحذير لما الدفعة أكبر من الباقي", () => {
    expect(paymentExceedsRemaining(8000, 7400)).toBe(true);
    expect(paymentExceedsRemaining(7400, 7400)).toBe(false);
    expect(paymentExceedsRemaining(1, 0)).toBe(true);
  });
});

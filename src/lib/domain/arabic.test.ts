import { describe, expect, it } from "vitest";
import { NOUNS, formatCount, unitAr } from "./arabic";

describe("formatCount", () => {
  it("بيجمع دكتور صح", () => {
    expect(formatCount(0, NOUNS.doctor)).toBe("0 دكتور");
    expect(formatCount(1, NOUNS.doctor)).toBe("دكتور واحد");
    expect(formatCount(2, NOUNS.doctor)).toBe("دكتورين");
    expect(formatCount(3, NOUNS.doctor)).toBe("3 دكاترة");
    expect(formatCount(10, NOUNS.doctor)).toBe("10 دكاترة");
    expect(formatCount(11, NOUNS.doctor)).toBe("11 دكتور");
    expect(formatCount(99, NOUNS.doctor)).toBe("99 دكتور");
    expect(formatCount(100, NOUNS.doctor)).toBe("100 دكتور");
    expect(formatCount(103, NOUNS.doctor)).toBe("103 دكاترة");
    expect(formatCount(111, NOUNS.doctor)).toBe("111 دكتور");
  });

  it("المؤنث بياخد واحدة", () => {
    expect(formatCount(1, NOUNS.case)).toBe("حالة واحدة");
    expect(formatCount(2, NOUNS.case)).toBe("حالتين");
    expect(formatCount(5, NOUNS.case)).toBe("5 حالات");
  });

  it("bare بيشيل واحد", () => {
    expect(formatCount(1, NOUNS.order, { bare: true })).toBe("طلب");
  });

  it("طلب/يوم", () => {
    expect(formatCount(2, NOUNS.order)).toBe("طلبين");
    expect(formatCount(4, NOUNS.order)).toBe("4 طلبات");
    expect(formatCount(12, NOUNS.order)).toBe("12 طلب");
    expect(formatCount(2, NOUNS.day)).toBe("يومين");
    expect(formatCount(7, NOUNS.day)).toBe("7 أيام");
  });
});

describe("unitAr", () => {
  it("الاسم بعد رقم معروض لوحده", () => {
    expect(unitAr(1, NOUNS.case)).toBe("حالة");
    expect(unitAr(2, NOUNS.case)).toBe("حالة");
    expect(unitAr(3, NOUNS.case)).toBe("حالات");
    expect(unitAr(16, NOUNS.order)).toBe("طلب");
    expect(unitAr(0, NOUNS.order)).toBe("طلب");
  });
});

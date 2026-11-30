import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  cairoToday,
  formatDateAr,
  formatRelativeDay,
  formatTimeAr,
  isLastDayOfMonth,
  isValidIsoDate,
  isValidMonthKey,
  monthBounds,
  monthLabel,
} from "./dates";

describe("dates", () => {
  it("اليوم بتوقيت القاهرة (بعد منتصف الليل بتوقيت مصر يبقى اليوم اللي بعده)", () => {
    // 22:30 UTC = 00:30 تاني يوم في القاهرة (UTC+2 في الشتا)
    expect(cairoToday(new Date("2026-11-22T22:30:00Z"))).toBe("2026-11-23");
    expect(cairoToday(new Date("2026-11-23T10:00:00Z"))).toBe("2026-11-23");
  });

  it("صحة التاريخ", () => {
    expect(isValidIsoDate("2026-11-23")).toBe(true);
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("23/11/2026")).toBe(false);
  });

  it("صحة مفتاح الشهر", () => {
    expect(isValidMonthKey("2026-11")).toBe(true);
    expect(isValidMonthKey("2026-13")).toBe(false);
  });

  it("إضافة أيام وشهور", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-11-23", -1)).toBe("2026-11-22");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });

  it("حدود الشهر", () => {
    expect(monthBounds("2026-11")).toEqual({ start: "2026-11-01", end: "2026-12-01" });
    expect(monthBounds("2026-12")).toEqual({ start: "2026-12-01", end: "2027-01-01" });
  });

  it("النصوص بالعربي", () => {
    expect(monthLabel("2026-11")).toBe("نوفمبر 2026");
    expect(formatDateAr("2026-11-23")).toBe("23 نوفمبر 2026");
    expect(formatRelativeDay("2026-11-23", "2026-11-23")).toBe("اليوم");
    expect(formatRelativeDay("2026-11-22", "2026-11-23")).toBe("أمس");
    expect(formatRelativeDay("2026-11-26", "2026-11-23")).toBe("26 نوفمبر 2026");
  });

  it("آخر يوم في الشهر", () => {
    expect(isLastDayOfMonth("2026-11-30")).toBe(true);
    expect(isLastDayOfMonth("2026-11-29")).toBe(false);
    expect(isLastDayOfMonth("2028-02-29")).toBe(true);
    expect(isLastDayOfMonth("2026-12-31")).toBe(true);
  });

  it("الساعة بصيغة 12 ساعة بالعربي", () => {
    // 14:12 UTC = 16:12 القاهرة
    expect(formatTimeAr("2026-11-23T14:12:00Z")).toBe("4:12 م");
  });
});

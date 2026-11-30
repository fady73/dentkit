import { describe, expect, it } from "vitest";
import { buildOrderCounts, type OpenOrderRow } from "./order-counts";

const today = "2026-11-30";

describe("buildOrderCounts", () => {
  const openRows: OpenOrderRow[] = [
    { status: "receive", due_date: "2026-11-28" }, // متأخر
    { status: "design", due_date: today }, // النهارده
    { status: "manufacture", due_date: "2026-12-05" },
    { status: "ready", due_date: "2026-11-29" }, // جاهز ومتأخر
    { status: "ready", due_date: "2026-12-01" },
  ];
  const counts = buildOrderCounts({ openRows, delivered: 7, cancelled: 3, awaitingConfirmation: 2, today });

  it("قيد التنفيذ + جاهز = المفتوح (الكارت والجدول نفس الرقم)", () => {
    expect(counts.open).toBe(5);
    expect(counts.ready).toBe(2);
    expect(counts.inProgress).toBe(3);
    expect(counts.inProgress + counts.ready).toBe(counts.open);
  });

  it("الإجمالي = المفتوح + المتسلم، من غير الملغي ومن غير المستني تأكيد", () => {
    expect(counts.total).toBe(12);
    expect(counts.cancelled).toBe(3);
    expect(counts.awaitingConfirmation).toBe(2);
  });

  it("المتأخر وميعاد النهارده", () => {
    expect(counts.late).toBe(2);
    expect(counts.dueToday).toBe(1);
  });

  it("بيتجاهل أي صف متسلم اتبعت بالغلط مع المفتوح", () => {
    const withDelivered = buildOrderCounts({
      openRows: [...openRows, { status: "delivered", due_date: "2026-11-01" }],
      delivered: 7,
      cancelled: 0,
      awaitingConfirmation: 0,
      today,
    });
    expect(withDelivered.open).toBe(5);
    expect(withDelivered.late).toBe(2);
  });

  it("معمل فاضي", () => {
    expect(buildOrderCounts({ openRows: [], delivered: 0, cancelled: 0, awaitingConfirmation: 0, today })).toEqual({
      total: 0,
      open: 0,
      inProgress: 0,
      ready: 0,
      delivered: 0,
      late: 0,
      dueToday: 0,
      cancelled: 0,
      awaitingConfirmation: 0,
    });
  });
});

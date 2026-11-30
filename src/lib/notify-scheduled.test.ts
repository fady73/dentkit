import { describe, expect, it } from "vitest";
import {
  cairoHour,
  dayDiff,
  digestCounts,
  digestIsDue,
  dueSettingsOf,
  expiryThreshold,
  isQuietHour,
  planDigest,
  planDues,
  planSubscriptionExpiring,
  planUnconfirmed,
  unconfirmedStage,
  type OpenOrder,
} from "./notify-scheduled";
import { buildNotification } from "./notify-templates";

const TODAY = "2026-11-30";

function order(overrides: Partial<OpenOrder> = {}): OpenOrder {
  return {
    id: "o1",
    lab_id: "lab1",
    doctor_id: "d1",
    patient_name: "مريض",
    due_date: TODAY,
    status: "design",
    source: "lab",
    confirmed_at: "2026-11-01T10:00:00Z",
    created_at: "2026-11-01T10:00:00Z",
    cancelled_at: null,
    assigned_to: null,
    ...overrides,
  };
}

describe("time helpers", () => {
  it("cairoHour بتحسب توقيت القاهرة (شتاء +2)", () => {
    expect(cairoHour(new Date("2026-11-30T07:00:00Z"))).toBe(9);
    expect(cairoHour(new Date("2026-11-30T22:30:00Z"))).toBe(0);
  });
  it("dayDiff", () => {
    expect(dayDiff("2026-12-02", TODAY)).toBe(2);
    expect(dayDiff("2026-11-29", TODAY)).toBe(-1);
  });
  it("ساعات الهدوء", () => {
    expect(isQuietHour(23)).toBe(true);
    expect(isQuietHour(3)).toBe(true);
    expect(isQuietHour(8)).toBe(false);
    expect(isQuietHour(21)).toBe(false);
  });
});

describe("subscription_expiring", () => {
  it("العتبات", () => {
    expect([0, 1, 2, 3, 4, 7].map(expiryThreshold)).toEqual([0, 1, 3, 3, 7, 7]);
    expect(expiryThreshold(8)).toBeNull();
    expect(expiryThreshold(-1)).toBeNull();
  });
  it("الباقات المدفوعة بس وبمفتاح لكل عتبة", () => {
    const out = planSubscriptionExpiring(
      [
        { id: "a", plan: "pro", plan_expires_at: "2026-12-03" },
        { id: "b", plan: "trial", plan_expires_at: "2026-12-03" },
        { id: "c", plan: "basic", plan_expires_at: "2027-03-01" },
        { id: "d", plan: "basic", plan_expires_at: "2026-12-03", suspended_at: "2026-11-01T00:00:00Z" },
        { id: "e", plan: "basic", plan_expires_at: null },
      ],
      TODAY,
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ labId: "a", kind: "subscription_expiring", dedupeKey: "subscription_expiring:a:2026-12-03:3" });
    expect(out[0].params).toMatchObject({ daysLeft: 3 });
  });
});

describe("order_unconfirmed", () => {
  const now = new Date("2026-11-30T10:00:00Z"); // 12:00 القاهرة
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();

  it("المراحل", () => {
    expect(unconfirmedStage(1)).toBeNull();
    expect(unconfirmedStage(3)).toBe(3);
    expect(unconfirmedStage(23)).toBe(3);
    expect(unconfirmedStage(30)).toBe(24);
    expect(unconfirmedStage(24 * 8)).toBeNull();
  });

  it("طلبات الدكاترة الغير مؤكدة بس", () => {
    const out = planUnconfirmed({
      orders: [
        order({ id: "u1", source: "doctor", confirmed_at: null, created_at: hoursAgo(5) }),
        order({ id: "u2", source: "doctor", confirmed_at: null, created_at: hoursAgo(1) }),
        order({ id: "u3", source: "lab", confirmed_at: null, created_at: hoursAgo(5) }),
        order({ id: "u4", source: "doctor", confirmed_at: "2026-11-30T08:00:00Z", created_at: hoursAgo(5) }),
        order({ id: "u5", source: "doctor", confirmed_at: null, created_at: hoursAgo(30) }),
      ],
      doctorNames: new Map([["d1", "أحمد"]]),
      now,
    });
    expect(out.map((o) => o.dedupeKey).sort()).toEqual(["order_unconfirmed:u1:3", "order_unconfirmed:u5:24"]);
    expect(out[0].params).toMatchObject({ doctorName: "أحمد" });
  });

  it("مفيش تذكيرات بالليل", () => {
    const night = new Date("2026-11-30T21:00:00Z"); // 23:00 القاهرة
    const out = planUnconfirmed({
      orders: [order({ source: "doctor", confirmed_at: null, created_at: new Date(night.getTime() - 5 * 3_600_000).toISOString() })],
      doctorNames: new Map(),
      now: night,
    });
    expect(out).toEqual([]);
  });

  it("الإشعار نفسه ما فيهوش تليفون", () => {
    const content = buildNotification("order_unconfirmed", { orderId: "o1", doctorName: "أحمد", hours: 5 }, "owner");
    expect(content?.url).toBe("/orders/o1");
  });
});

describe("due_digest", () => {
  const staff = [
    { id: "owner", lab_id: "lab1", role: "owner" },
    { id: "tech1", lab_id: "lab1", role: "technician" },
    { id: "tech2", lab_id: "lab1", role: "technician" },
    { id: "doc", lab_id: "lab1", role: "doctor" },
  ];

  it("إعدادات افتراضية وتنضيف", () => {
    expect(dueSettingsOf(undefined)).toEqual({ enabled: true, hour: 9, days: [0, 1] });
    expect(dueSettingsOf({ lab_id: "x", due_alert_enabled: false, due_alert_hour: 30, due_alert_days: [3, 1, 9, 1] })).toEqual({
      enabled: false,
      hour: 9,
      days: [1, 3],
    });
  });

  it("بيبعت من ساعة المعمل وبعدها", () => {
    const s = { enabled: true, hour: 9, days: [0, 1] };
    expect(digestIsDue(s, 8)).toBe(false);
    expect(digestIsDue(s, 9)).toBe(true);
    expect(digestIsDue(s, 15)).toBe(true);
    expect(digestIsDue({ ...s, enabled: false }, 12)).toBe(false);
  });

  it("العدادات حسب الأيام المختارة، والمتأخر دايمًا", () => {
    const orders = [
      order({ id: "a", due_date: TODAY }),
      order({ id: "b", due_date: "2026-12-01" }),
      order({ id: "c", due_date: "2026-12-03" }),
      order({ id: "d", due_date: "2026-11-20" }),
      order({ id: "e", due_date: TODAY, status: "delivered" }),
      order({ id: "f", due_date: TODAY, cancelled_at: "2026-11-29T00:00:00Z" }),
      order({ id: "g", due_date: TODAY, confirmed_at: null }),
    ];
    const viewer = { id: "owner", role: "owner" as const };
    expect(digestCounts(orders, TODAY, [0, 1], viewer)).toMatchObject({ today: 1, tomorrow: 1, later: 0, late: 1 });
    expect(digestCounts(orders, TODAY, [0], viewer)).toMatchObject({ today: 1, tomorrow: 0, late: 1 });
    expect(digestCounts(orders, TODAY, [0, 1, 3], viewer)).toMatchObject({ today: 1, tomorrow: 1, later: 1, laterDays: 3 });
  });

  it("الفني بيشوف اللي متسند له أو غير المتسند", () => {
    const orders = [
      order({ id: "a", assigned_to: "tech1" }),
      order({ id: "b", assigned_to: "tech2" }),
      order({ id: "c", assigned_to: null }),
    ];
    expect(digestCounts(orders, TODAY, [0], { id: "tech1", role: "technician" }).today).toBe(2);
    expect(digestCounts(orders, TODAY, [0], { id: "tech2", role: "technician" }).today).toBe(2);
    expect(digestCounts(orders, TODAY, [0], { id: "owner", role: "owner" }).today).toBe(3);
  });

  it("planDigest: مستلم لكل مستخدم، ومن غير صفر ولا دكتور ولا اللي اتبعتلهم", () => {
    const orders = [order({ id: "a", assigned_to: "tech1" })];
    const out = planDigest({
      labId: "lab1",
      orders,
      staff,
      settings: { enabled: true, hour: 9, days: [0, 1] },
      today: TODAY,
      alreadySent: new Set(["owner"]),
    });
    expect(out.map((i) => i.recipients)).toEqual([["tech1"]]);
    expect(out[0].dedupeKey).toBe(`due_digest:${TODAY}`);

    expect(planDigest({ labId: "lab1", orders: [], staff, settings: { enabled: true, hour: 9, days: [0] }, today: TODAY })).toEqual([]);
  });

  it("نص الملخص فيه later وبدون أسعار للفني", () => {
    const content = buildNotification("due_digest", { today: 1, tomorrow: 0, later: 2, laterDays: 3, late: 1 }, "technician");
    expect(content?.body).toContain("طلب واحد للتسليم النهارده");
    expect(content?.body).toContain("طلبين للتسليم خلال 3 أيام");
    expect(content?.body).toContain("طلب واحد متأخر");
  });
});

describe("dues_overdue", () => {
  const candidates = [
    { doctorId: "a", doctorName: "أ", balance: 5000, monthsOverdue: 2 },
    { doctorId: "b", doctorName: "ب", balance: 100, monthsOverdue: 3 },
    { doctorId: "c", doctorName: "ج", balance: 9000, monthsOverdue: 1 },
    { doctorId: "d", doctorName: "د", balance: -50, monthsOverdue: 4 },
  ];

  it("فلترة بالأشهر والحد الأدنى وترتيب بالمبلغ", () => {
    const out = planDues({ labId: "lab1", candidates, overdueMonths: 2, minBalance: 500, today: TODAY });
    expect(out.map((i) => i.params?.doctorId)).toEqual(["a"]);
    expect(out[0].dedupeKey).toBe("dues_overdue:a:2026-11");

    const loose = planDues({ labId: "lab1", candidates, overdueMonths: 1, minBalance: 0, today: TODAY });
    expect(loose.map((i) => i.params?.doctorId)).toEqual(["c", "a", "b"]);
  });

  it("حد أقصى للعدد", () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ doctorId: `d${i}`, doctorName: "x", balance: 100 + i, monthsOverdue: 2 }));
    expect(planDues({ labId: "lab1", candidates: many, overdueMonths: 1, minBalance: 0, today: TODAY })).toHaveLength(10);
  });
});

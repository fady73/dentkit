import { describe, expect, it } from "vitest";
import { planRows, type NotificationInsert } from "./notify-core";
import {
  doctorClaimPush,
  labSuspendedNotify,
  newOrderNotify,
  ordersUsageLevel,
  passwordChangedNotify,
  paymentTransferNotify,
  planLimitNotify,
  techStatusNotify,
} from "./notify-events";
import type { ProfileRow } from "./notify-recipients";

const LAB = "11111111-1111-4111-8111-111111111111";
const ORDER = "22222222-2222-4222-8222-222222222222";
const CLAIM = "33333333-3333-4333-8333-333333333333";
const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const TECH_ID = "00000000-0000-4000-8000-000000000002";
const TECH2_ID = "00000000-0000-4000-8000-000000000003";

const profile = (id: string, role: string, active = true): ProfileRow => ({ id, lab_id: LAB, role, active, archived_at: null });
const PROFILES = [profile(OWNER_ID, "owner"), profile(TECH_ID, "technician"), profile(TECH2_ID, "technician")];

const rowsOf = (input: Parameters<typeof planRows>[0]) => planRows(input, PROFILES);
const usersOf = (rows: NotificationInsert[]) => rows.map((r) => r.user_id).sort();
const allText = (rows: NotificationInsert[]) => rows.map((r) => `${r.title} ${r.body}`).join(" | ");
const SENSITIVE = /01\d{9}|\d{7,}|جنيه|ج\.م|EGP|\b(?:800|1200|1,200|500)\b/;

describe("new_order: الدكتور عمل طلب من لينكه", () => {
  const input = newOrderNotify({
    labId: LAB,
    orderId: ORDER,
    doctorName: "أحمد 01012345678",
    patientName: "محمد علي",
    caseType: "زيركون 800 جنيه",
  });

  it("النوع والمفتاح والطلب", () => {
    expect(input.kind).toBe("new_order");
    expect(input.dedupeKey).toBe(`new_order:${ORDER}`);
    expect(input.refId).toBe(ORDER);
    expect(input.actorUserId).toBeNull();
  });

  it("المالك والفنيين كلهم يستلموا، والرابط على الطلب", () => {
    const rows = rowsOf(input);
    expect(usersOf(rows)).toEqual([OWNER_ID, TECH_ID, TECH2_ID].sort());
    for (const row of rows) expect(row.url).toBe(`/orders/${ORDER}`);
    expect(new Set(rows.map((r) => r.dedupe_key))).toEqual(new Set([`new_order:${ORDER}`]));
  });

  it("نسخة الفني من غير سعر ولا تليفون الدكتور", () => {
    const tech = rowsOf(input).filter((r) => r.user_id !== OWNER_ID);
    expect(tech).toHaveLength(2);
    expect(allText(tech)).not.toMatch(SENSITIVE);
    expect(allText(tech)).toContain("محمد علي");
  });
});

describe("tech_status: الفني غيّر حالة", () => {
  const base = {
    labId: LAB,
    orderId: ORDER,
    orderNumber: 17,
    techName: "كريم",
    patientName: "سارة",
    status: "ready" as const,
    actorUserId: TECH_ID,
    at: new Date("2026-11-30T10:15:20.000Z"),
  };

  it("لو اللي غيّر المالك: مفيش إشعار", () => {
    expect(techStatusNotify({ ...base, actorRole: "owner", actorUserId: OWNER_ID })).toBeNull();
  });

  it("للمالك بس، والفني اللي غيّر مبيستلمش (ولا زميله)", () => {
    const input = techStatusNotify({ ...base, actorRole: "technician" });
    expect(input).not.toBeNull();
    expect(input!.kind).toBe("tech_status");
    const rows = rowsOf(input!);
    expect(usersOf(rows)).toEqual([OWNER_ID]);
    expect(rows[0].url).toBe(`/orders/${ORDER}`);
  });

  it("النص فيه اسم الفني ورقم الطلب والحالة، ومفيش أسعار", () => {
    const row = rowsOf(techStatusNotify({ ...base, actorRole: "technician" })!)[0];
    expect(row.body).toContain("الفني كريم");
    expect(row.body).toContain("A-17");
    expect(row.body).toContain("جاهز");
    expect(row.body).toContain("سارة");
    expect(`${row.title} ${row.body}`).not.toMatch(SENSITIVE);
  });

  it("المفتاح ثابت لنفس الطلب والحالة والدقيقة، ويتغيّر مع الحالة أو الدقيقة", () => {
    const a = techStatusNotify({ ...base, actorRole: "technician" })!;
    const same = techStatusNotify({ ...base, actorRole: "technician", at: new Date("2026-11-30T10:15:59.999Z") })!;
    const later = techStatusNotify({ ...base, actorRole: "technician", at: new Date("2026-11-30T10:16:00.000Z") })!;
    const other = techStatusNotify({ ...base, actorRole: "technician", status: "delivered" })!;
    expect(a.dedupeKey).toBe(`tech_status:${ORDER}:ready:2026-11-30T10:15`);
    expect(same.dedupeKey).toBe(a.dedupeKey);
    expect(later.dedupeKey).not.toBe(a.dedupeKey);
    expect(other.dedupeKey).not.toBe(a.dedupeKey);
  });
});

describe("payment_transfer: الدكتور بعت إيصال", () => {
  const input = paymentTransferNotify({ labId: LAB, claimId: CLAIM, doctorName: "منى", amount: 1250 });

  it("المالك بس، ومفتاح لكل إيصال", () => {
    expect(input.kind).toBe("payment_transfer");
    expect(input.dedupeKey).toBe(`payment_transfer:${CLAIM}`);
    const rows = rowsOf(input);
    expect(usersOf(rows)).toEqual([OWNER_ID]);
    expect(rows[0].url).toBe("/payments/transfers");
  });

  it("نسخة المالك فيها المبلغ والدكتور", () => {
    const row = rowsOf(input)[0];
    expect(row.title).toContain("منى");
    expect(row.body).toMatch(/1[,٬.]?250/);
  });
});

describe("doctorClaimPush: رد على الدكتور", () => {
  it("تأكيد", () => {
    const payload = doctorClaimPush({ result: "confirmed", labName: "معمل النور", portalToken: "tok123", claimId: CLAIM });
    expect(payload.title).toContain("تم تأكيد تحويلك");
    expect(payload.title).toContain("معمل النور");
    expect(payload.url).toBe("/d/tok123/account");
    expect(payload.tag).toBe(`claim-${CLAIM}`);
  });

  it("رفض مع السبب", () => {
    const payload = doctorClaimPush({
      result: "rejected",
      labName: "معمل النور",
      portalToken: "tok123",
      claimId: CLAIM,
      reason: "  الصورة مش واضحة  ",
    });
    expect(payload.title).toContain("تم رفض الإيصال");
    expect(payload.body).toBe("السبب: الصورة مش واضحة");
  });

  it("رفض من غير سبب ما بيطلعش undefined", () => {
    const payload = doctorClaimPush({ result: "rejected", labName: "", portalToken: "t", claimId: CLAIM, reason: null });
    expect(payload.title).toBe("تم رفض الإيصال");
    expect(payload.body).not.toContain("undefined");
    expect(payload.body).not.toContain("السبب");
  });

  it("العنوان والنص في حدود الإشعار", () => {
    const payload = doctorClaimPush({
      result: "rejected",
      labName: "م".repeat(200),
      portalToken: "t",
      claimId: CLAIM,
      reason: "س".repeat(500),
    });
    expect(Array.from(payload.title).length).toBeLessThanOrEqual(60);
    expect(Array.from(payload.body).length).toBeLessThanOrEqual(120);
  });
});

describe("plan_limit: حد الباقة", () => {
  it("80% بالظبط زي البانر: warn، وعند الحد full", () => {
    expect(ordersUsageLevel(7, 10)).toBeNull();
    expect(ordersUsageLevel(8, 10)).toBe("warn");
    expect(ordersUsageLevel(9, 10)).toBe("warn");
    expect(ordersUsageLevel(10, 10)).toBe("full");
    expect(ordersUsageLevel(500, null)).toBeNull();
  });

  it("للمالك بس (حتى لو كل الطاقم موجود)، ومفتاح لكل حد ومستوى وفترة", () => {
    const warn = planLimitNotify({ labId: LAB, limitKey: "orders", level: "warn", used: 8, limit: 10, period: "2026-11-05" });
    const full = planLimitNotify({ labId: LAB, limitKey: "orders", level: "full", used: 10, limit: 10, period: "2026-11-05" });
    expect(warn.kind).toBe("plan_limit");
    expect(usersOf(rowsOf(warn))).toEqual([OWNER_ID]);
    expect(warn.dedupeKey).toBe("plan_limit:orders:warn:2026-11-05");
    expect(full.dedupeKey).toBe("plan_limit:orders:full:2026-11-05");
    expect(planLimitNotify({ labId: LAB, limitKey: "users", level: "full", used: 1, limit: 1, period: "202611" }).dedupeKey).toBe(
      "plan_limit:users:full:202611",
    );
  });

  it("الفاعل مش بيتستثنى: المالك بيستلم حتى لو هو اللي ضغط", () => {
    const input = planLimitNotify({ labId: LAB, limitKey: "orders", level: "full", used: 10, limit: 10, period: "p" });
    expect(input.actorUserId).toBeNull();
    expect(usersOf(rowsOf(input))).toEqual([OWNER_ID]);
  });

  it("النص: عدّاد الاستخدام، والمنع بيبان 100%", () => {
    const warn = rowsOf(planLimitNotify({ labId: LAB, limitKey: "orders", level: "warn", used: 8, limit: 10, period: "p" }))[0];
    expect(warn.title).toContain("قربت");
    expect(warn.body).toContain("8");
    expect(warn.body).toContain("10");
    const blocked = rowsOf(planLimitNotify({ labId: LAB, limitKey: "orders", level: "full", used: 3, limit: 10, period: "p" }))[0];
    expect(blocked.title).toContain("وصلت");
    expect(blocked.body).toContain("10 من 10");
    // باقة واحدة: مفيش أعلى منها نرقّي لها، فالحد الزيادة بيتطلب من الدعم الفني
    expect(warn.url).toBe("/support");
    expect(warn.body).not.toContain("رقّي");
  });
});

describe("password_changed: تنبيه أمان", () => {
  const at = new Date("2026-11-30T09:00:30.000Z");

  it("المالك غيّر باسورد فني: الفني بس يستلم (المالك لأ)", () => {
    const input = passwordChangedNotify({ labId: LAB, userId: TECH_ID, actorName: "المالك", at });
    expect(input.kind).toBe("password_changed");
    const rows = rowsOf(input);
    expect(usersOf(rows)).toEqual([TECH_ID]);
    expect(rows[0].url).toBe("/profile");
    expect(rows[0].body).toContain("المالك");
  });

  it("المستخدم غيّر باسورده بنفسه: بيستلم هو (includeActor)", () => {
    const owner = rowsOf({ ...passwordChangedNotify({ labId: LAB, userId: OWNER_ID, at }), actorUserId: OWNER_ID });
    expect(usersOf(owner)).toEqual([OWNER_ID]);
    const tech = rowsOf({ ...passwordChangedNotify({ labId: LAB, userId: TECH_ID, at }), actorUserId: TECH_ID });
    expect(usersOf(tech)).toEqual([TECH_ID]);
    expect(tech[0].body).toContain("كلّم المالك");
  });

  it("مفيش أي باسورد ولا بيانات حساسة في الإدخال", () => {
    const json = JSON.stringify(passwordChangedNotify({ labId: LAB, userId: TECH_ID, actorName: "المالك", at }));
    expect(json).not.toMatch(/password"|كلمة المرور:/i);
  });

  it("المفتاح لكل مستخدم ودقيقة", () => {
    const key = passwordChangedNotify({ labId: LAB, userId: TECH_ID, at }).dedupeKey;
    expect(key).toBe(`password_changed:${TECH_ID}:2026-11-30T09:00`);
    expect(passwordChangedNotify({ labId: LAB, userId: TECH_ID, at: new Date("2026-11-30T09:00:59Z") }).dedupeKey).toBe(key);
    expect(passwordChangedNotify({ labId: LAB, userId: TECH2_ID, at }).dedupeKey).not.toBe(key);
  });
});

describe("lab_suspended: الأدمن وقّف المعمل", () => {
  it("للمالك بس، والمفتاح بوقت الإيقاف", () => {
    const input = labSuspendedNotify({ labId: LAB, suspendedAt: "2026-11-30T10:00:00.000Z" });
    expect(input.kind).toBe("lab_suspended");
    expect(input.dedupeKey).toBe(`lab_suspended:${LAB}:2026-11-30T10:00:00.000Z`);
    expect(input.dedupeKey!.length).toBeLessThanOrEqual(200);
    expect(usersOf(rowsOf(input))).toEqual([OWNER_ID]);
  });

  it("السبب مش بيتحط في الإشعار", () => {
    const row = rowsOf(labSuspendedNotify({ labId: LAB, suspendedAt: "x" }))[0];
    expect(row.body).not.toMatch(/سبب/);
  });
});

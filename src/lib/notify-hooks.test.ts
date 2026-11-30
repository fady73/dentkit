import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LabAccess } from "./plan-access";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  afterCalls: 0,
  afterThrows: false,
  hasKey: true,
  notifyLab: vi.fn(),
  dispatchPending: vi.fn(),
  sendDoctorPush: vi.fn(),
  tables: {} as Record<string, { data?: Row | null; count?: number }>,
}));

function chain(table: string) {
  const result = () => h.tables[table] ?? { data: null, count: 0 };
  const c: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gte", "lt"]) c[m] = () => c;
  c.maybeSingle = () => Promise.resolve({ data: result().data ?? null, error: null });
  c.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
    Promise.resolve({ data: result().data ?? null, count: result().count ?? 0, error: null }).then(res, rej);
  return c;
}
const fakeAdmin = { from: (table: string) => chain(table) };

vi.mock("next/server", () => ({
  after: (fn: () => unknown) => {
    if (h.afterThrows) throw new Error("outside request scope");
    h.afterCalls += 1;
    void fn();
  },
}));
vi.mock("@/lib/supabase/admin", () => ({ hasAdminKey: () => h.hasKey, createAdminClient: () => fakeAdmin }));
vi.mock("@/lib/notify", () => ({ notifyLab: h.notifyLab, dispatchPending: h.dispatchPending }));
vi.mock("@/lib/push", () => ({ sendDoctorPush: h.sendDoctorPush }));

import {
  deliverNotify,
  fireNotify,
  fireUsersLimit,
  notifyDoctorOfClaim,
  notifyOrdersUsage,
  runAfterResponse,
} from "./notify-hooks";

const LAB = "11111111-1111-4111-8111-111111111111";
const input = { labId: LAB, kind: "new_order", dedupeKey: "new_order:o1" } as const;
const access = (plan: string) => ({ plan, expired: false, expiresAt: null, daysLeft: null }) as unknown as LabAccess;

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  h.afterCalls = 0;
  h.afterThrows = false;
  h.hasKey = true;
  h.tables = {};
  h.notifyLab.mockReset().mockResolvedValue({ ok: true, inserted: 1, recipients: 1 });
  h.dispatchPending.mockReset().mockResolvedValue({ claimed: 0, sent: 0, skippedRows: 0, failed: 0, retry: 0 });
  h.sendDoctorPush.mockReset().mockResolvedValue({ result: "sent", sent: 1, failed: 0, removed: 0 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("fireNotify / deliverNotify", () => {
  it("بيشتغل بعد الرد، وبيسجّل من غير إرسال داخلي وبعدين يبعت مرة واحدة", async () => {
    fireNotify(input);
    await flush();
    expect(h.afterCalls).toBe(1);
    expect(h.notifyLab).toHaveBeenCalledWith(input, { deliver: "none" });
    expect(h.dispatchPending).toHaveBeenCalledTimes(1);
  });

  it("التكرار (inserted 0): مفيش إرسال", async () => {
    h.notifyLab.mockResolvedValue({ ok: true, inserted: 0, recipients: 1 });
    await deliverNotify(input);
    expect(h.dispatchPending).not.toHaveBeenCalled();
  });

  it("فشل التسجيل مش بيوقف حاجة ومش بيبعت", async () => {
    h.notifyLab.mockResolvedValue({ ok: false, inserted: 0, recipients: 0, error: "x" });
    await expect(deliverNotify(input)).resolves.toBeUndefined();
    expect(h.dispatchPending).not.toHaveBeenCalled();
  });

  it("لو notifyLab أو dispatchPending رموا: مفيش استثناء بيطلع", async () => {
    h.notifyLab.mockRejectedValue(new Error("boom"));
    await expect(deliverNotify(input)).resolves.toBeUndefined();
    h.notifyLab.mockResolvedValue({ ok: true, inserted: 1, recipients: 1 });
    h.dispatchPending.mockRejectedValue(new Error("fcm down"));
    await expect(deliverNotify(input)).resolves.toBeUndefined();
    expect(() => fireNotify(input)).not.toThrow();
    await flush();
  });

  it("برا نطاق الطلب (after بترمي): بيشتغل في الخلفية برضه ومن غير استثناء", async () => {
    h.afterThrows = true;
    expect(() => fireNotify(input)).not.toThrow();
    await flush();
    expect(h.notifyLab).toHaveBeenCalledTimes(1);
  });

  it("runAfterResponse بيبلع خطأ المهمة", async () => {
    expect(() => runAfterResponse(async () => Promise.reject(new Error("bad")))).not.toThrow();
    await flush();
  });

  it("حد المستخدمين: مفتاح بالشهر", async () => {
    fireUsersLimit({ labId: LAB, limit: 1 });
    await flush();
    const sent = h.notifyLab.mock.calls[0][0];
    expect(sent).toMatchObject({ labId: LAB, kind: "plan_limit" });
    expect(sent.dedupeKey).toMatch(/^plan_limit:users:full:\d{6}$/);
  });
});

describe("notifyOrdersUsage (حد الطلبات)", () => {
  const setup = (count: number) => {
    h.tables.labs = { data: { created_at: "2026-01-01T10:00:00Z" } };
    h.tables.orders = { count };
  };

  it("تحت 80%: مفيش إشعار", async () => {
    setup(7);
    await notifyOrdersUsage({ labId: LAB, access: access("trial") });
    expect(h.notifyLab).not.toHaveBeenCalled();
  });

  it("وصل 80%: warn للمالك بمفتاح الدورة", async () => {
    setup(8);
    await notifyOrdersUsage({ labId: LAB, access: access("trial") });
    expect(h.notifyLab).toHaveBeenCalledTimes(1);
    const sent = h.notifyLab.mock.calls[0][0];
    expect(sent).toMatchObject({ labId: LAB, kind: "plan_limit", params: { used: 8, limit: 10 } });
    expect(sent.dedupeKey).toMatch(/^plan_limit:orders:warn:\d{4}-\d{2}-\d{2}$/);
  });

  it("وصل الحد: full", async () => {
    setup(10);
    await notifyOrdersUsage({ labId: LAB, access: access("trial") });
    expect(h.notifyLab.mock.calls[0][0].dedupeKey).toMatch(/^plan_limit:orders:full:/);
  });

  it("الإضافة اتمنعت (blocked): full حتى لو العدّاد أقل", async () => {
    setup(3);
    await notifyOrdersUsage({ labId: LAB, access: access("trial"), blocked: true });
    const sent = h.notifyLab.mock.calls[0][0];
    expect(sent.dedupeKey).toMatch(/^plan_limit:orders:full:/);
    expect(sent.params).toMatchObject({ used: 10, limit: 10, percent: 100 });
  });

  it("باقة من غير حد: مفيش إشعار ولا استعلام", async () => {
    setup(1000);
    await notifyOrdersUsage({ labId: LAB, access: access("pro"), blocked: true });
    expect(h.notifyLab).not.toHaveBeenCalled();
  });

  it("من غير مفتاح الأدمن، أو لو الداتابيز اترمت: ساكت ومن غير استثناء", async () => {
    setup(10);
    h.hasKey = false;
    await expect(notifyOrdersUsage({ labId: LAB, access: access("trial") })).resolves.toBeUndefined();
    expect(h.notifyLab).not.toHaveBeenCalled();
    h.hasKey = true;
    h.notifyLab.mockRejectedValue(new Error("db"));
    await expect(notifyOrdersUsage({ labId: LAB, access: access("trial") })).resolves.toBeUndefined();
  });
});

describe("notifyDoctorOfClaim (رد على الدكتور)", () => {
  const ready = () => {
    h.tables.payment_claims = { data: { doctor_id: "doc-1" } };
    h.tables.doctors = { data: { id: "doc-1", portal_token: "tok-1" } };
    h.tables.labs = { data: { name: "معمل النور" } };
  };

  it("تأكيد: بيستخدم sendDoctorPush (kind manual) بنص عربي ورابط حساب الدكتور", async () => {
    ready();
    await notifyDoctorOfClaim({ labId: LAB, claimId: "c1", result: "confirmed" });
    expect(h.sendDoctorPush).toHaveBeenCalledTimes(1);
    const [client, target, payload] = h.sendDoctorPush.mock.calls[0];
    expect(client).toBe(fakeAdmin);
    expect(target).toEqual({ labId: LAB, doctorId: "doc-1", kind: "manual" });
    expect(payload.title).toContain("تم تأكيد تحويلك");
    expect(payload.url).toBe("/d/tok-1/account");
  });

  it("رفض بالسبب", async () => {
    ready();
    await notifyDoctorOfClaim({ labId: LAB, claimId: "c1", result: "rejected", reason: "الصورة مش واضحة" });
    const payload = h.sendDoctorPush.mock.calls[0][2];
    expect(payload.title).toContain("تم رفض الإيصال");
    expect(payload.body).toContain("الصورة مش واضحة");
  });

  it("مفيش إيصال في المعمل ده أو الدكتور من غير لينك: مفيش إرسال", async () => {
    ready();
    h.tables.payment_claims = { data: null };
    await notifyDoctorOfClaim({ labId: LAB, claimId: "c1", result: "confirmed" });
    ready();
    h.tables.doctors = { data: { id: "doc-1", portal_token: null } };
    await notifyDoctorOfClaim({ labId: LAB, claimId: "c1", result: "confirmed" });
    expect(h.sendDoctorPush).not.toHaveBeenCalled();
  });

  it("فشل الإرسال مش بيرمي", async () => {
    ready();
    h.sendDoctorPush.mockRejectedValue(new Error("fcm"));
    await expect(notifyDoctorOfClaim({ labId: LAB, claimId: "c1", result: "confirmed" })).resolves.toBeUndefined();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const sendFcm = vi.fn();
vi.mock("@/lib/fcm", () => ({
  isFcmConfigured: () => true,
  sendFcm: (...args: unknown[]) => sendFcm(...args),
}));

import { sendDoctorPush, sendToTokens, toData, type PushPayload } from "./push";

const PAYLOAD: PushPayload = { title: "عنوان", body: "نص", url: "/x", tag: "t", action: "افتح" };

type Calls = { deleted: { table: string; id: string }[]; logs: Record<string, unknown>[] };

function fakeSupabase(opts: { lab?: { plan: string; plan_expires_at: string | null } | null; subs?: { id: string; fcm_token: string }[] } = {}) {
  const calls: Calls = { deleted: [], logs: [] };
  const client = {
    from(table: string) {
      return {
        delete: () => ({
          eq: (_col: string, id: string) => {
            calls.deleted.push({ table, id });
            return Promise.resolve({ error: null });
          },
        }),
        insert: (row: Record<string, unknown>) => {
          calls.logs.push(row);
          return Promise.resolve({ error: null });
        },
        select: () => {
          const chain = {
            eq: () => chain,
            not: () => Promise.resolve({ data: opts.subs ?? [], error: null }),
            maybeSingle: () => Promise.resolve({ data: opts.lab === undefined ? { plan: "pro", plan_expires_at: null } : opts.lab, error: null }),
          };
          return chain;
        },
      };
    },
  };
  return { client: client as never, calls };
}

beforeEach(() => {
  sendFcm.mockReset();
});

describe("toData", () => {
  it("الحقول اللي الـ service worker بيقراها (كلها نصوص)", () => {
    const icons = { icon: "/icon.png", badge: "/badge" };
    expect(toData(PAYLOAD)).toEqual({ title: "عنوان", body: "نص", url: "/x", tag: "t", action: "افتح", ...icons });
    expect(toData({ title: "a", body: "b", url: "/" })).toEqual({ title: "a", body: "b", url: "/", tag: "", action: "", ...icons });
  });
});

describe("sendToTokens", () => {
  it("بيبعت لكل توكن ويتخطى المكرر", async () => {
    sendFcm.mockResolvedValue({ ok: true });
    const { client } = fakeSupabase();
    const out = await sendToTokens(
      client,
      [
        { table: "lab_push_tokens", id: "1", token: "A" },
        { table: "lab_push_tokens", id: "2", token: "A" },
        { table: "lab_push_tokens", id: "3", token: "B" },
      ],
      PAYLOAD,
    );
    expect(out).toMatchObject({ sent: 2, failed: 0, removed: 0 });
    expect(sendFcm).toHaveBeenCalledTimes(2);
    expect(sendFcm).toHaveBeenCalledWith("A", toData(PAYLOAD));
  });

  it("توكن منتهي (UNREGISTERED أو 404) بيتمسح من جدوله هو، وغيره بيتحسب فشل", async () => {
    sendFcm
      .mockResolvedValueOnce({ ok: false, statusCode: 404, code: "UNREGISTERED", message: "gone" })
      .mockResolvedValueOnce({ ok: false, statusCode: 404, code: "NOT_FOUND", message: "gone" })
      .mockResolvedValueOnce({ ok: false, statusCode: 500, code: "INTERNAL", message: "oops" })
      .mockResolvedValueOnce({ ok: true });
    const { client, calls } = fakeSupabase();
    const out = await sendToTokens(
      client,
      [
        { table: "lab_push_tokens", id: "t1", token: "A" },
        { table: "doctor_push_subscriptions", id: "t2", token: "B" },
        { table: "lab_push_tokens", id: "t3", token: "C" },
        { table: "lab_push_tokens", id: "t4", token: "D" },
      ],
      PAYLOAD,
    );
    expect(out).toMatchObject({ sent: 1, failed: 1, removed: 2, lastStatus: 500 });
    expect(out.lastMessage).toBe("INTERNAL: oops");
    expect(calls.deleted).toEqual([
      { table: "lab_push_tokens", id: "t1" },
      { table: "doctor_push_subscriptions", id: "t2" },
    ]);
  });

  it("ممكن نحقن sender بدل FCM", async () => {
    const sender = vi.fn().mockResolvedValue({ ok: true });
    const { client } = fakeSupabase();
    await sendToTokens(client, [{ table: "lab_push_tokens", id: "1", token: "A" }], PAYLOAD, sender);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sendFcm).not.toHaveBeenCalled();
  });
});

describe("sendDoctorPush (سلوك ما اتغيّرش)", () => {
  const target = { labId: "lab-1", doctorId: "doc-1" };

  it("بيبعت على اشتراكات الدكتور ويسجّل في push_log", async () => {
    sendFcm.mockResolvedValue({ ok: true });
    const { client, calls } = fakeSupabase({ subs: [{ id: "s1", fcm_token: "T1" }, { id: "s2", fcm_token: "T2" }] });
    const out = await sendDoctorPush(client, target, PAYLOAD);
    expect(out).toEqual({ result: "sent", sent: 2, failed: 0, removed: 0 });
    expect(calls.logs).toHaveLength(1);
    expect(calls.logs[0]).toMatchObject({ lab_id: "lab-1", doctor_id: "doc-1", kind: "payment_reminder", result: "sent" });
  });

  it("من غير اشتراكات: no_subscription ومفيش إرسال", async () => {
    const { client, calls } = fakeSupabase({ subs: [] });
    const out = await sendDoctorPush(client, target, PAYLOAD);
    expect(out.result).toBe("no_subscription");
    expect(sendFcm).not.toHaveBeenCalled();
    expect(calls.logs[0]).toMatchObject({ result: "no_subscription" });
  });

  it("اشتراك منتهي بيتشال من doctor_push_subscriptions", async () => {
    sendFcm.mockResolvedValue({ ok: false, statusCode: 404, code: "UNREGISTERED", message: "x" });
    const { client, calls } = fakeSupabase({ subs: [{ id: "s1", fcm_token: "T1" }] });
    const out = await sendDoctorPush(client, target, PAYLOAD);
    expect(out).toEqual({ result: "failed", sent: 0, failed: 0, removed: 1 });
    expect(calls.deleted).toEqual([{ table: "doctor_push_subscriptions", id: "s1" }]);
  });

  it("خطأ شبكة مايتحولش لخطأ: failed وبيتسجّل", async () => {
    sendFcm.mockRejectedValue(new Error("network"));
    const { client, calls } = fakeSupabase({ subs: [{ id: "s1", fcm_token: "T1" }] });
    const out = await sendDoctorPush(client, target, PAYLOAD);
    expect(out.result).toBe("failed");
    expect(String(calls.logs[0].detail)).toContain("network");
  });

  it("باقة المعمل من غير doctor_push (تجربة منتهية): مفيش إرسال", async () => {
    const { client, calls } = fakeSupabase({ lab: { plan: "trial", plan_expires_at: "2000-01-01" }, subs: [{ id: "s1", fcm_token: "T1" }] });
    const out = await sendDoctorPush(client, target, PAYLOAD);
    expect(out.result).toBe("failed");
    expect(sendFcm).not.toHaveBeenCalled();
    expect(String(calls.logs[0].detail)).toContain("باقة");
  });
});

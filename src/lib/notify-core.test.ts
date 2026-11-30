import { describe, expect, it, vi } from "vitest";
import {
  MAX_ATTEMPTS,
  backoffSeconds,
  payloadOf,
  processRow,
  runDispatch,
  type DispatchPorts,
  type FinishPatch,
  type NotificationRow,
  type RecipientRow,
} from "./notify-core";
import type { PushPayload, SendSummary, TokenTarget } from "./push";

const LAB = "lab-1";
const OWNER: RecipientRow = { id: "owner-1", lab_id: LAB, role: "owner", active: true, archived_at: null };
const TECH: RecipientRow = { id: "tech-1", lab_id: LAB, role: "technician", active: true, archived_at: null };

function row(over: Partial<NotificationRow> = {}): NotificationRow {
  return {
    id: "n1",
    lab_id: LAB,
    user_id: "tech-1",
    kind: "new_order",
    title: "طلب جديد من د. أحمد",
    body: "المريض: منى",
    ref_id: "ref-1",
    url: "/orders/1",
    push_attempts: 1,
    ...over,
  };
}

const sent: SendSummary = { sent: 1, failed: 0, removed: 0, lastStatus: null, lastMessage: null };

type Setup = {
  users?: Record<string, RecipientRow | null>;
  queue?: NotificationRow[][];
  tokens?: TokenTarget[];
  summary?: SendSummary | Error;
  pushOff?: boolean;
  lab?: { plan: unknown; plan_expires_at: unknown; suspended_at?: string | null } | null;
  configured?: boolean;
};

function fake(setup: Setup = {}) {
  const finished: { id: string; patch: FinishPatch }[] = [];
  const payloads: PushPayload[] = [];
  const queue = [...(setup.queue ?? [])];
  let clock = 0;
  const ports: DispatchPorts = {
    configured: () => setup.configured ?? true,
    claim: vi.fn(async () => queue.shift() ?? []),
    recipient: vi.fn(async (userId: string) => (setup.users ? (setup.users[userId] ?? null) : userId === "owner-1" ? OWNER : TECH)),
    pushEnabled: vi.fn(async () => !setup.pushOff),
    lab: vi.fn(async () => (setup.lab === undefined ? { plan: "pro", plan_expires_at: null } : setup.lab)),
    hasFeature: vi.fn(() => true),
    tokens: vi.fn(async () => setup.tokens ?? [{ table: "lab_push_tokens" as const, id: "t1", token: "tok-1" }]),
    send: vi.fn(async (_targets: TokenTarget[], payload: PushPayload) => {
      payloads.push(payload);
      if (setup.summary instanceof Error) throw setup.summary;
      return setup.summary ?? sent;
    }),
    finish: vi.fn(async (id: string, patch: FinishPatch) => {
      finished.push({ id, patch });
    }),
    fanOut: vi.fn(async () => 0),
    now: () => (clock += 1),
  };
  return { ports, finished, payloads };
}

describe("processRow", () => {
  it("نجاح: sent وبيبعت data بالحقول اللي الـ service worker بيقراها", async () => {
    const { ports, finished, payloads } = fake();
    expect(await processRow(row(), ports)).toBe("sent");
    expect(finished).toEqual([{ id: "n1", patch: { state: "sent" } }]);
    expect(payloads[0]).toEqual({
      title: "طلب جديد من د. أحمد",
      body: "المريض: منى",
      url: "/orders/1",
      tag: "new_order-ref-1",
      action: "افتح الطلب",
    });
  });

  it("الفني: النص بيتنضف تاني من الأرقام والأسعار، والرابط الخارجي بيتغير", () => {
    const payload = payloadOf(row({ title: "طلب 01012345678", body: "تاج 500 جنيه", url: "https://evil.example" }), "technician");
    expect(payload.title).toBe("طلب");
    expect(payload.body).toBe("تاج");
    expect(payload.url).toBe("/today");
  });

  it("توكن منتهي اتمسح ومفيش غيره: skipped (مش بيعيد)", async () => {
    const { ports, finished } = fake({ summary: { sent: 0, failed: 0, removed: 1, lastStatus: 404, lastMessage: "UNREGISTERED" } });
    expect(await processRow(row(), ports)).toBe("skipped");
    expect(finished[0].patch).toEqual({ state: "skipped", reason: "tokens_invalid" });
  });

  it("نجح على جهاز وفشل على التاني: sent", async () => {
    const { ports } = fake({ summary: { sent: 1, failed: 1, removed: 0, lastStatus: 500, lastMessage: "x" } });
    expect(await processRow(row(), ports)).toBe("sent");
  });

  it("فشل مؤقت: retry بتأخير، وبعد 3 محاولات failed", async () => {
    const fail: SendSummary = { sent: 0, failed: 1, removed: 0, lastStatus: 503, lastMessage: "UNAVAILABLE: busy" };
    const first = fake({ summary: fail });
    expect(await processRow(row({ push_attempts: 1 }), first.ports)).toBe("retry");
    expect(first.finished[0].patch).toEqual({ state: "retry", error: "UNAVAILABLE: busy", delaySeconds: backoffSeconds(1) });

    const second = fake({ summary: fail });
    expect(await processRow(row({ push_attempts: 2 }), second.ports)).toBe("retry");
    expect((second.finished[0].patch as { delaySeconds: number }).delaySeconds).toBeGreaterThan(backoffSeconds(1));

    const last = fake({ summary: fail });
    expect(await processRow(row({ push_attempts: MAX_ATTEMPTS }), last.ports)).toBe("failed");
    expect(last.finished[0].patch).toEqual({ state: "failed", error: "UNAVAILABLE: busy" });
  });

  it("خطأ شبكة (exception) بيتعامل زي الفشل المؤقت من غير ما يرمي", async () => {
    const { ports, finished } = fake({ summary: new Error("network down") });
    expect(await processRow(row(), ports)).toBe("retry");
    expect((finished[0].patch as { error: string }).error).toContain("network down");
  });

  it("خطأ داخلي في الداتابيز مايرميش", async () => {
    const { ports } = fake();
    ports.tokens = vi.fn(async () => {
      throw new Error("db down");
    });
    await expect(processRow(row(), ports)).resolves.toBe("retry");
  });

  it("مفيش توكنات: skipped", async () => {
    const { ports, finished } = fake({ tokens: [] });
    expect(await processRow(row(), ports)).toBe("skipped");
    expect(finished[0].patch).toEqual({ state: "skipped", reason: "no_tokens" });
    expect(ports.send).not.toHaveBeenCalled();
  });

  it("المستلم موقوف أو اتنقل لمعمل تاني أو اتمسح: skipped من غير إرسال", async () => {
    for (const user of [
      { ...TECH, active: false },
      { ...TECH, archived_at: "2026-01-01" },
      { ...TECH, lab_id: "other" },
      null,
    ]) {
      const { ports, finished } = fake({ users: { "tech-1": user } });
      expect(await processRow(row(), ports)).toBe("skipped");
      expect(finished[0].patch).toEqual({ state: "skipped", reason: "recipient_inactive" });
      expect(ports.send).not.toHaveBeenCalled();
    }
  });

  it("نوع للمالك بس لفني (حتى لو الصف اتسجّل): skipped", async () => {
    const { ports, finished } = fake();
    expect(await processRow(row({ kind: "payment_transfer" }), ports)).toBe("skipped");
    expect(finished[0].patch).toEqual({ state: "skipped", reason: "owner_only" });
    expect(ports.send).not.toHaveBeenCalled();
  });

  it("المستخدم قفل الـ push: skipped", async () => {
    const { ports, finished } = fake({ pushOff: true });
    expect(await processRow(row(), ports)).toBe("skipped");
    expect(finished[0].patch).toEqual({ state: "skipped", reason: "pref_off" });
  });

  it("معمل موقوف: الأنواع العادية skipped، وإشعارات الاشتراك والإيقاف بتتبعت للمالك", async () => {
    const suspended = { plan: "pro", plan_expires_at: null, suspended_at: "2026-01-01" };
    const normal = fake({ lab: suspended });
    expect(await processRow(row(), normal.ports)).toBe("skipped");
    expect(normal.finished[0].patch).toEqual({ state: "skipped", reason: "lab_suspended" });

    for (const kind of ["lab_suspended", "subscription_expiring", "plan_limit"]) {
      const important = fake({ lab: suspended });
      expect(await processRow(row({ kind, user_id: "owner-1" }), important.ports), kind).toBe("sent");
    }
  });

  it("الأنواع الجديدة كلها بتتبعت (مفيش نوع ماتعرفوش)", async () => {
    const { ports } = fake();
    expect(await processRow(row({ kind: "unknown_kind" }), ports)).toBe("skipped");
    expect(await processRow(row({ user_id: null }), ports)).toBe("skipped");
  });

  it("طلب الصفحة العامة للمالك بيتنسخ للفنيين، وصف الفني ما بيتنسخش تاني", async () => {
    const owner = fake();
    await processRow(row({ kind: "doctor_order", user_id: "owner-1", url: "/requests" }), owner.ports);
    expect(owner.ports.fanOut).toHaveBeenCalledTimes(1);

    const tech = fake();
    await processRow(row({ kind: "doctor_order", user_id: "tech-1", url: "/requests" }), tech.ports);
    expect(tech.ports.fanOut).not.toHaveBeenCalled();
  });

  it("طلب الصفحة اللي السيرفر اتعامل معاه (ليه dedupe_key) ما بيتنسخش للفنيين تاني", async () => {
    const owner = fake();
    await processRow(row({ kind: "doctor_order", user_id: "owner-1", url: "/orders/1", dedupe_key: "doctor_order:req-1" }), owner.ports);
    expect(owner.ports.fanOut).not.toHaveBeenCalled();
  });

  it("فشل النسخ للفنيين مايمنعش إرسال إشعار المالك", async () => {
    const { ports } = fake();
    ports.fanOut = vi.fn(async () => {
      throw new Error("boom");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await processRow(row({ kind: "doctor_order", user_id: "owner-1", url: "/requests" }), ports)).toBe("sent");
  });
});

describe("runDispatch", () => {
  it("من غير إعدادات Firebase: مفيش claim", async () => {
    const { ports } = fake({ configured: false });
    const summary = await runDispatch(ports);
    expect(summary.skipped).toBe("push_not_configured");
    expect(ports.claim).not.toHaveBeenCalled();
  });

  it("بيعدّي على الدفعات ويجمّع النتائج، وصف بيفشل مايوقفش الباقي", async () => {
    const { ports } = fake({
      queue: [[row({ id: "a" }), row({ id: "b", user_id: "gone" }), row({ id: "c", kind: "x" })], [row({ id: "d" })]],
      users: { "tech-1": TECH, gone: null },
    });
    const summary = await runDispatch(ports, { limit: 10 });
    expect(summary).toMatchObject({ claimed: 4, sent: 2, skippedRows: 2, failed: 0, retry: 0 });
  });

  it("بيقف لما الدفعات تخلص أو الوقت يخلص", async () => {
    const empty = fake({ queue: [] });
    expect((await runDispatch(empty.ports)).claimed).toBe(0);

    const limited = fake({ queue: [[row({ id: "a" })], [row({ id: "b" })], [row({ id: "c" })]] });
    await runDispatch(limited.ports, { maxRounds: 2 });
    expect(limited.ports.claim).toHaveBeenCalledTimes(2);

    const timed = fake({ queue: [[row({ id: "a" })], [row({ id: "b" })]] });
    await runDispatch(timed.ports, { budgetMs: 0 });
    expect(timed.ports.claim).not.toHaveBeenCalled();
  });

  it("الحد الأقصى للدفعة 100", async () => {
    const { ports } = fake({ queue: [[]] });
    await runDispatch(ports, { limit: 5000 });
    expect(ports.claim).toHaveBeenCalledWith(100);
  });
});

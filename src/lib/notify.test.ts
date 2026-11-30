import { beforeEach, describe, expect, it, vi } from "vitest";

// ===== داتابيز مزيفة بسيطة: select بيرجّع البيانات اللي بنحطها، وupsert بيحاكي (user_id, dedupe_key) unique =====
type Row = Record<string, unknown>;
const state = {
  profiles: [] as Row[],
  prefs: [] as Row[],
  inserted: [] as Row[],
  seen: new Set<string>(),
  batchFails: false,
  afterCalls: 0,
};

function selectChain(data: () => Row[]) {
  const chain: Record<string, unknown> = {};
  const done = () => Promise.resolve({ data: data(), error: null });
  for (const m of ["select", "eq", "in", "order", "limit"]) chain[m] = () => chain;
  chain.maybeSingle = () => Promise.resolve({ data: data()[0] ?? null, error: null });
  chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => done().then(res, rej);
  return chain;
}

function upsertResult(rows: Row[]) {
  const out: Row[] = [];
  for (const row of rows) {
    const key = row.dedupe_key ? `${row.user_id}|${row.dedupe_key}` : null;
    if (key && state.seen.has(key)) continue;
    if (key) state.seen.add(key);
    state.inserted.push(row);
    out.push({ id: `n${state.inserted.length}` });
  }
  return out;
}

const fakeAdmin = {
  from(table: string) {
    if (table === "profiles") return selectChain(() => state.profiles);
    if (table === "notification_prefs") return selectChain(() => state.prefs);
    if (table === "lab_notifications") {
      return {
        upsert(payload: Row | Row[]) {
          const rows = Array.isArray(payload) ? payload : [payload];
          return {
            select: () => {
              if (state.batchFails && Array.isArray(payload)) {
                return Promise.resolve({ data: null, error: { message: "batch failed" } });
              }
              return Promise.resolve({ data: upsertResult(rows), error: null });
            },
          };
        },
      };
    }
    return selectChain(() => []);
  },
  rpc: vi.fn(async () => ({ data: [], error: null })),
};

vi.mock("@/lib/supabase/admin", () => ({
  hasAdminKey: () => true,
  createAdminClient: () => fakeAdmin,
}));
vi.mock("next/server", () => ({
  after: (fn: () => unknown) => {
    state.afterCalls += 1;
    void fn();
  },
}));

import { notifyLab } from "./notify";

const LAB = "11111111-1111-4111-8111-111111111111";
const owner = { id: "00000000-0000-4000-8000-000000000001", lab_id: LAB, role: "owner", active: true, archived_at: null };
const tech = { id: "00000000-0000-4000-8000-000000000002", lab_id: LAB, role: "technician", active: true, archived_at: null };

beforeEach(() => {
  state.profiles = [owner, tech];
  state.prefs = [];
  state.inserted = [];
  state.seen = new Set();
  state.batchFails = false;
  state.afterCalls = 0;
  fakeAdmin.rpc.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("notifyLab", () => {
  it("بيسجّل صف لكل مستلم وبيبدأ الإرسال بعد الرد", async () => {
    const result = await notifyLab({ labId: LAB, kind: "new_order", params: { doctorName: "أحمد", orderId: "o1" } });
    expect(result).toMatchObject({ ok: true, inserted: 2, recipients: 2 });
    expect(state.inserted.map((r) => r.user_id).sort()).toEqual([owner.id, tech.id].sort());
    expect(state.afterCalls).toBe(1);
  });

  it("نوع للمالك بس: المالك بس", async () => {
    const result = await notifyLab({ labId: LAB, kind: "payment_transfer", params: { amount: 100 } });
    expect(result.inserted).toBe(1);
    expect(state.inserted[0].user_id).toBe(owner.id);
  });

  it("نفس dedupeKey مرتين = إشعار واحد، والتكرار مايبدأش إرسال", async () => {
    const input = { labId: LAB, kind: "plan_limit", dedupeKey: "plan_80:2026-11" } as const;
    expect((await notifyLab(input)).inserted).toBe(1);
    expect(state.afterCalls).toBe(1);
    const second = await notifyLab(input);
    expect(second).toMatchObject({ ok: true, inserted: 0 });
    expect(state.inserted).toHaveLength(1);
    expect(state.afterCalls).toBe(1);
  });

  it("من غير dedupeKey كل مرة صف جديد", async () => {
    await notifyLab({ labId: LAB, kind: "plan_limit" });
    await notifyLab({ labId: LAB, kind: "plan_limit" });
    expect(state.inserted).toHaveLength(2);
  });

  it("الفاعل مابيستلمش", async () => {
    await notifyLab({ labId: LAB, kind: "new_order", actorUserId: owner.id });
    expect(state.inserted.map((r) => r.user_id)).toEqual([tech.id]);
  });

  it("فشل الدفعة: بيجرّب كل صف لوحده", async () => {
    state.batchFails = true;
    const result = await notifyLab({ labId: LAB, kind: "new_order" });
    expect(result.inserted).toBe(2);
  });

  it("deliver none: بيسجّل من غير إرسال", async () => {
    await notifyLab({ labId: LAB, kind: "plan_limit" }, { deliver: "none" });
    expect(state.afterCalls).toBe(0);
    expect(state.inserted).toHaveLength(1);
  });

  it("مايرميش أبدًا: معمل غلط أو خطأ داتابيز", async () => {
    await expect(notifyLab({ labId: "bad", kind: "new_order" })).resolves.toMatchObject({ ok: true, inserted: 0 });
    const original = fakeAdmin.from;
    fakeAdmin.from = () => {
      throw new Error("db exploded");
    };
    const result = await notifyLab({ labId: LAB, kind: "new_order" });
    fakeAdmin.from = original;
    expect(result.ok).toBe(false);
    expect(result.error).toContain("db exploded");
  });
});

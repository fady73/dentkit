import { describe, expect, it } from "vitest";
import { resolveRecipients, type PrefRow, type ProfileRow } from "./notify-recipients";
import { planRows } from "./notify-core";
import { OWNER_ONLY_KINDS, STAFF_KINDS } from "./notify-templates";

const LAB = "11111111-1111-4111-8111-111111111111";
const OTHER_LAB = "22222222-2222-4222-8222-222222222222";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const owner: ProfileRow = { id: id(1), lab_id: LAB, role: "owner", active: true, archived_at: null };
const tech1: ProfileRow = { id: id(2), lab_id: LAB, role: "technician", active: true, archived_at: null };
const tech2: ProfileRow = { id: id(3), lab_id: LAB, role: "technician", active: true, archived_at: null };
const paused: ProfileRow = { id: id(4), lab_id: LAB, role: "technician", active: false, archived_at: null };
const archived: ProfileRow = { id: id(5), lab_id: LAB, role: "technician", active: true, archived_at: "2026-01-01" };
const stranger: ProfileRow = { id: id(6), lab_id: OTHER_LAB, role: "owner", active: true, archived_at: null };
const everyone = [owner, tech1, tech2, paused, archived, stranger];

const ids = (list: { userId: string }[]) => list.map((r) => r.userId).sort();

describe("resolveRecipients", () => {
  it("الأنواع الخاصة بالمالك: المالك بس", () => {
    for (const kind of OWNER_ONLY_KINDS) {
      expect(ids(resolveRecipients({ kind, labId: LAB, profiles: everyone })), kind).toEqual([owner.id]);
    }
  });

  it("أنواع الطاقم: المالك والفنيين الشغالين بس من نفس المعمل", () => {
    for (const kind of STAFF_KINDS) {
      expect(ids(resolveRecipients({ kind, labId: LAB, profiles: everyone })), kind).toEqual([owner.id, tech1.id, tech2.id].sort());
    }
  });

  it("الفني بيستلم نسخة technician والمالك owner", () => {
    const out = resolveRecipients({ kind: "new_order", labId: LAB, profiles: [owner, tech1] });
    expect(out.find((r) => r.userId === owner.id)?.audience).toBe("owner");
    expect(out.find((r) => r.userId === tech1.id)?.audience).toBe("technician");
  });

  it("اللي عمل الحدث مابيستلمش (إلا لو includeActor)", () => {
    expect(ids(resolveRecipients({ kind: "new_order", labId: LAB, profiles: everyone, actorUserId: owner.id }))).toEqual(
      [tech1.id, tech2.id].sort(),
    );
    expect(
      ids(resolveRecipients({ kind: "new_order", labId: LAB, profiles: everyone, actorUserId: owner.id, includeActor: true })),
    ).toContain(owner.id);
    expect(resolveRecipients({ kind: "tech_status", labId: LAB, profiles: everyone, actorUserId: owner.id })).toEqual([]);
  });

  it("مستلمين محددين: بس اللي مسموح لهم بالنوع", () => {
    expect(ids(resolveRecipients({ kind: "order_assigned", labId: LAB, profiles: everyone, userIds: [tech1.id] }))).toEqual([tech1.id]);
    // فني متحدد لنوع للمالك بس: مفيش
    expect(resolveRecipients({ kind: "payment_transfer", labId: LAB, profiles: everyone, userIds: [tech1.id] })).toEqual([]);
    // موقوف أو مؤرشف أو معمل تاني: مفيش
    expect(resolveRecipients({ kind: "order_assigned", labId: LAB, profiles: everyone, userIds: [paused.id, archived.id, stranger.id] })).toEqual([]);
  });

  describe("التفضيلات", () => {
    const pref = (user: ProfileRow, kind: string, push: boolean, in_app: boolean): PrefRow => ({ user_id: user.id, kind, push, in_app });

    it("push مقفول بس: بيتسجّل بدون push", () => {
      const out = resolveRecipients({
        kind: "new_order",
        labId: LAB,
        profiles: [owner, tech1],
        prefs: [pref(tech1, "new_order", false, true)],
      });
      expect(out.find((r) => r.userId === tech1.id)?.push).toBe(false);
      expect(out.find((r) => r.userId === owner.id)?.push).toBe(true);
    });

    it("push والتطبيق الاتنين مقفولين: المستخدم بيتشال", () => {
      const out = resolveRecipients({
        kind: "new_order",
        labId: LAB,
        profiles: [owner, tech1],
        prefs: [pref(tech1, "new_order", false, false)],
      });
      expect(ids(out)).toEqual([owner.id]);
    });

    it("تفضيل نوع تاني مايأثرش", () => {
      const out = resolveRecipients({
        kind: "new_order",
        labId: LAB,
        profiles: [owner, tech1],
        prefs: [pref(tech1, "due_digest", false, false)],
      });
      expect(ids(out)).toEqual([owner.id, tech1.id].sort());
    });
  });

  it("نوع مجهول أو بروفايل مكرر", () => {
    expect(resolveRecipients({ kind: "hacked" as never, labId: LAB, profiles: everyone })).toEqual([]);
    expect(ids(resolveRecipients({ kind: "new_order", labId: LAB, profiles: [owner, owner] }))).toEqual([owner.id]);
  });
});

describe("planRows", () => {
  const params = { doctorName: "أحمد", patientName: "منى", orderId: id(99), caseType: "تاج 500 جنيه" };

  it("بيعمل صف لكل مستلم بنفس مفتاح منع التكرار", () => {
    const rows = planRows({ labId: LAB, kind: "new_order", params, dedupeKey: "new_order:abc" }, everyone);
    expect(rows.map((r) => r.user_id).sort()).toEqual([owner.id, tech1.id, tech2.id].sort());
    for (const row of rows) {
      expect(row.dedupe_key).toBe("new_order:abc");
      expect(row.lab_id).toBe(LAB);
      expect(row.push_state).toBe("pending");
      expect(row.url).toBe(`/orders/${id(99)}`);
    }
  });

  it("الفني من غير سعر والمالك بنفس النص الأصلي", () => {
    const rows = planRows({ labId: LAB, kind: "new_order", params }, [owner, tech1]);
    const t = rows.find((r) => r.user_id === tech1.id)!;
    const o = rows.find((r) => r.user_id === owner.id)!;
    expect(t.body).not.toMatch(/جنيه|500/);
    expect(o.body).toContain("500");
  });

  it("push مقفول: الصف skipped", () => {
    const rows = planRows({ labId: LAB, kind: "new_order", params }, [owner], [
      { user_id: owner.id, kind: "new_order", push: false, in_app: true },
    ]);
    expect(rows[0].push_state).toBe("skipped");
  });

  it("title وbody وurl من برا بيتنضفوا، والرابط الخارجي بيتتجاهل", () => {
    const [row] = planRows(
      { labId: LAB, kind: "new_order", title: `  عاجل 01012345678 ${"ا".repeat(200)}`, body: "تحويل 900 جنيه", url: "https://evil.example" },
      [tech1],
    );
    expect(Array.from(row.title).length).toBeLessThanOrEqual(60);
    expect(row.title).not.toMatch(/01012345678/);
    expect(row.body).not.toMatch(/900|جنيه/);
    expect(row.url).toBe("/orders");
  });

  it("dedupe_key بيتقص عند 200، وref_id لازم يكون uuid", () => {
    const [row] = planRows({ labId: LAB, kind: "plan_limit", dedupeKey: "x".repeat(500), refId: "not-uuid" }, [owner]);
    expect(row.dedupe_key).toHaveLength(200);
    expect(row.ref_id).toBeNull();
  });

  it("معمل مش uuid أو نوع غلط: مفيش صفوف", () => {
    expect(planRows({ labId: "x", kind: "new_order" }, everyone)).toEqual([]);
    expect(planRows({ labId: LAB, kind: "nope" as never }, everyone)).toEqual([]);
  });
});

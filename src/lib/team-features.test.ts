import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildWorkload } from "./team-workload";
import { permErrorMessage, permsFrom } from "./team-perms";
import {
  INVITE_DAYS,
  acceptInvite,
  createInvite,
  inviteState,
  revokeInvite,
  type InviteRow,
  type JoinPorts,
  type OwnerInvitePorts,
} from "./invite-service";

const root = join(__dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const NOW = new Date("2026-03-10T10:00:00Z");
const TOKEN = "a".repeat(43);

// ===== حمل الشغل =====

describe("buildWorkload", () => {
  const people = [
    { id: "owner", name: "المالك", role: "owner" as const },
    { id: "t1", name: "أحمد", role: "technician" as const },
    { id: "t2", name: "سارة", role: "technician" as const },
  ];

  it("بيعد المفتوح والمتأخر والنهارده والجاهز لكل فني، والمش متسند لوحده", () => {
    const { rows, unassigned } = buildWorkload({
      people,
      today: "2026-03-10",
      openOrders: [
        { assigned_to: "t1", status: "design", due_date: "2026-03-08" },
        { assigned_to: "t1", status: "manufacture", due_date: "2026-03-10" },
        { assigned_to: "t1", status: "ready", due_date: "2026-03-01" },
        { assigned_to: null, status: "receive", due_date: "2026-03-09" },
      ],
      deliveredAssignees: ["t2", "t2", null],
    });
    const ahmed = rows.find((row) => row.id === "t1");
    expect(ahmed).toMatchObject({ open: 3, late: 1, dueToday: 1, ready: 1 });
    expect(rows.find((row) => row.id === "t2")).toMatchObject({ open: 0, deliveredThisMonth: 2 });
    expect(unassigned).toMatchObject({ open: 1, late: 1, deliveredThisMonth: 1 });
  });

  it("الفنيين الأول بالأكتر شغلًا والمالك في الآخر", () => {
    const { rows } = buildWorkload({
      people,
      today: "2026-03-10",
      openOrders: [{ assigned_to: "t2", status: "design", due_date: "2026-03-20" }],
      deliveredAssignees: [],
    });
    expect(rows.map((row) => row.id)).toEqual(["t2", "t1", "owner"]);
  });

  it("فني موقوف لسه عليه شغل بيظهر", () => {
    const { rows } = buildWorkload({
      people,
      today: "2026-03-10",
      openOrders: [{ assigned_to: "gone", status: "design", due_date: "2026-03-20" }],
      deliveredAssignees: [],
    });
    expect(rows.find((row) => row.id === "gone")).toMatchObject({ name: "فني موقوف", open: 1 });
  });
});

// ===== الصلاحيات =====

describe("صلاحيات الفني", () => {
  it("المالك والعمود الناقص (قبل 057): كله مسموح", () => {
    expect(permsFrom("owner", { can_create_orders: false })).toEqual({ createOrders: true, changeStatus: true, allOrders: true });
    expect(permsFrom("technician", {})).toEqual({ createOrders: true, changeStatus: true, allOrders: true });
  });

  it("الفني بياخد اللي في الصف", () => {
    expect(permsFrom("technician", { can_create_orders: false, sees_all_orders: false })).toEqual({
      createOrders: false,
      changeStatus: true,
      allOrders: false,
    });
  });

  it("رسايل أخطاء الـ triggers", () => {
    expect(permErrorMessage("ERROR: perm_create_orders")).toContain("تسجيل طلبات");
    expect(permErrorMessage("perm_change_status")).toContain("تغيير حالة");
    expect(permErrorMessage("something else")).toBeNull();
  });

  it("الداتابيز بتفرض الصلاحيات، والفني ما يغيّرش صلاحياته", () => {
    const sql = read("supabase/migrations/057_team_permissions_invites.sql");
    expect(sql).toContain("raise exception 'perm_create_orders'");
    expect(sql).toContain("raise exception 'perm_change_status'");
    expect(sql).toMatch(/create policy orders_select[\s\S]*my_perm\('all_orders'\) or assigned_to = auth\.uid\(\)/);
    expect(sql).toMatch(/profiles_lock_role[\s\S]*can_create_orders is distinct[\s\S]*sees_all_orders is distinct/);
  });

  it("الأكشنز بتتشيك على الصلاحية قبل الداتابيز", () => {
    const actions = read("src/app/(app)/orders/actions.ts");
    expect(actions).toMatch(/createOrder[\s\S]*?ctx\.perms\.createOrders/);
    expect(actions).toMatch(/changeStatus[\s\S]*?ctx\.perms\.changeStatus/);
  });
});

// ===== الدعوات =====

function invite(overrides: Partial<InviteRow> = {}): InviteRow {
  return {
    id: "inv-1",
    labId: "lab-1",
    labName: "معمل النور",
    expiresAt: "2026-03-15T10:00:00Z",
    usedAt: null,
    revokedAt: null,
    ...overrides,
  };
}

describe("inviteState", () => {
  it("كل الحالات", () => {
    expect(inviteState(null, NOW)).toBe("missing");
    expect(inviteState(invite(), NOW)).toBe("ok");
    expect(inviteState(invite({ usedAt: "2026-03-09T00:00:00Z" }), NOW)).toBe("used");
    expect(inviteState(invite({ revokedAt: "2026-03-09T00:00:00Z" }), NOW)).toBe("revoked");
    expect(inviteState(invite({ expiresAt: "2026-03-10T09:59:59Z" }), NOW)).toBe("expired");
  });
});

function ownerPorts(overrides: Partial<{ owner: boolean; active: number; recent: number; insertOk: boolean; auditFails: boolean }> = {}) {
  const o = { owner: true, active: 2, recent: 0, insertOk: true, auditFails: false, ...overrides };
  const calls: string[] = [];
  const inserted: { token: string; expiresAt: string }[] = [];
  const ports: OwnerInvitePorts = {
    async isOwner() {
      calls.push("isOwner");
      return o.owner;
    },
    async activeCount() {
      return o.active;
    },
    async recentCount() {
      return o.recent;
    },
    async audit() {
      calls.push("audit");
      if (o.auditFails) throw new Error("down");
    },
    newToken() {
      return TOKEN;
    },
    async insertInvite(row) {
      calls.push("insertInvite");
      inserted.push(row);
      return o.insertOk ? { id: "inv-1" } : null;
    },
    async revokeInvite() {
      calls.push("revokeInvite");
      return true;
    },
  };
  return { ports, calls, inserted };
}

const ACCESS = { planName: "DentKit", usersLimit: 5 };

describe("createInvite / revokeInvite", () => {
  it("غير المالك: مرفوض", async () => {
    const fake = ownerPorts({ owner: false });
    expect(await createInvite(fake.ports, ACCESS, NOW)).toMatchObject({ ok: false, code: "forbidden" });
    expect(fake.calls).toEqual(["isOwner"]);
  });

  it("المعمل مليان: مفيش دعوة", async () => {
    const fake = ownerPorts({ active: 5 });
    expect(await createInvite(fake.ports, ACCESS, NOW)).toMatchObject({ ok: false, code: "limit" });
    expect(fake.calls).not.toContain("insertInvite");
  });

  it(`اللينك صالح ${INVITE_DAYS} أيام والسجل قبل الكتابة`, async () => {
    const fake = ownerPorts();
    const result = await createInvite(fake.ports, ACCESS, NOW);
    expect(result).toMatchObject({ ok: true, token: TOKEN, expiresAt: "2026-03-17T10:00:00.000Z" });
    expect(fake.calls.indexOf("audit")).toBeLessThan(fake.calls.indexOf("insertInvite"));
  });

  it("السجل فشل: مفيش لينك", async () => {
    const fake = ownerPorts({ auditFails: true });
    expect(await createInvite(fake.ports, ACCESS, NOW)).toMatchObject({ ok: false, code: "audit" });
    expect(fake.inserted).toHaveLength(0);
  });

  it("الإلغاء للمالك بس", async () => {
    const fake = ownerPorts({ owner: false });
    expect(await revokeInvite(fake.ports, { inviteId: "inv-1" }, NOW)).toMatchObject({ ok: false, code: "forbidden" });
    expect(fake.calls).not.toContain("revokeInvite");
  });
});

function joinPorts(overrides: Partial<{ invite: InviteRow | null; locked: boolean; active: number; claim: boolean; profile: "ok" | "limit" | "failed" }> = {}) {
  const o = { invite: invite(), locked: false, active: 2, claim: true, profile: "ok" as const, ...overrides };
  const calls: string[] = [];
  const ports: JoinPorts = {
    async findInvite() {
      return o.invite;
    },
    async labAccess() {
      return { locked: o.locked, access: ACCESS };
    },
    async labActiveCount() {
      return o.active;
    },
    async createAuthUser() {
      calls.push("createAuthUser");
      return { id: "new-user" };
    },
    async deleteAuthUser() {
      calls.push("deleteAuthUser");
      return true;
    },
    async claimInvite() {
      calls.push("claimInvite");
      return o.claim;
    },
    async releaseInvite() {
      calls.push("releaseInvite");
    },
    async insertProfile() {
      calls.push("insertProfile");
      return o.profile;
    },
    async audit() {
      calls.push("audit");
    },
  };
  return { ports, calls };
}

describe("acceptInvite", () => {
  const input = { token: TOKEN, fullName: " محمد ", email: " Mo@Lab.TEST ", password: "Sup3r-Secret" };

  it("لينك سليم: حساب، حجز، ربط بالمعمل", async () => {
    const fake = joinPorts();
    expect(await acceptInvite(fake.ports, input, NOW)).toEqual({ ok: true, email: "mo@lab.test", labId: "lab-1" });
    expect(fake.calls).toEqual(["createAuthUser", "claimInvite", "insertProfile", "audit"]);
  });

  it("لينك مستخدم أو منتهي: مفيش حساب", async () => {
    for (const bad of [invite({ usedAt: "x" }), invite({ expiresAt: "2026-03-01T00:00:00Z" }), null]) {
      const fake = joinPorts({ invite: bad });
      expect(await acceptInvite(fake.ports, input, NOW)).toMatchObject({ ok: false, code: "state" });
      expect(fake.calls).toHaveLength(0);
    }
  });

  it("المعمل مقفول أو مليان: مفيش حساب", async () => {
    expect((await acceptInvite(joinPorts({ locked: true }).ports, input, NOW)).ok).toBe(false);
    const full = joinPorts({ active: 5 });
    expect(await acceptInvite(full.ports, input, NOW)).toMatchObject({ ok: false, code: "limit" });
    expect(full.calls).toHaveLength(0);
  });

  it("اتنين فتحوا نفس اللينك: التاني حسابه بيتمسح", async () => {
    const fake = joinPorts({ claim: false });
    expect(await acceptInvite(fake.ports, input, NOW)).toMatchObject({ ok: false, code: "state" });
    expect(fake.calls).toEqual(["createAuthUser", "claimInvite", "deleteAuthUser"]);
  });

  it("الربط بالمعمل فشل: الحساب بيتمسح واللينك يرجع صالح", async () => {
    const fake = joinPorts({ profile: "failed" });
    expect((await acceptInvite(fake.ports, input, NOW)).ok).toBe(false);
    expect(fake.calls).toEqual(["createAuthUser", "claimInvite", "insertProfile", "deleteAuthUser", "releaseInvite"]);
  });

  it("باسورد قصير أو توكن غلط: رفض قبل أي حاجة", async () => {
    const fake = joinPorts();
    expect((await acceptInvite(fake.ports, { ...input, password: "short" }, NOW)).ok).toBe(false);
    expect((await acceptInvite(fake.ports, { ...input, token: "bad" }, NOW)).ok).toBe(false);
    expect(fake.calls).toHaveLength(0);
  });

  it("صفحة الدعوة عامة في الـ proxy", () => {
    expect(read("src/proxy.ts")).toContain('"/join"');
  });
});

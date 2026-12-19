import { describe, expect, it } from "vitest";
import {
  RATE,
  activateTechnician,
  archivedEmail,
  changeTechnicianPassword,
  createTechnician,
  isRateLimited,
  removeTechnician,
  suspendTechnician,
  updateTechnicianPerms,
  type AuthCreateResult,
  type ProfileWrite,
  type TeamMember,
  type TeamPorts,
} from "./team-service";

const OWNER: TeamMember = { id: "owner-1", full_name: "المالك", email: "owner@lab.test", role: "owner", active: true };
const TECH: TeamMember = { id: "tech-1", full_name: "أحمد", email: "ahmed@lab.test", role: "technician", active: true };
const PAUSED: TeamMember = { id: "tech-2", full_name: "علي", email: "ali@lab.test", role: "technician", active: false };

const ACCESS = { planName: "الأساسية", usersLimit: 3 };
const PASSWORD = "Sup3r-Secret-Pass";

type Overrides = Partial<{
  owner: boolean;
  members: TeamMember[];
  active: number;
  recent: number;
  auditFails: boolean;
  create: AuthCreateResult;
  insert: ProfileWrite;
  setProfile: ProfileWrite;
  deleteOk: boolean;
  updateOk: boolean;
  revokeOk: boolean;
}>;

function fakePorts(overrides: Overrides = {}) {
  const calls: { name: string; args: unknown[] }[] = [];
  const log = (name: string, ...args: unknown[]) => calls.push({ name, args });
  const o = { owner: true, members: [OWNER, TECH, PAUSED], active: 2, recent: 0, deleteOk: true, updateOk: true, revokeOk: true, ...overrides };

  const ports: TeamPorts = {
    async isOwner() {
      log("isOwner");
      return o.owner;
    },
    async members() {
      log("members");
      return o.members;
    },
    async activeCount() {
      log("activeCount");
      return o.active;
    },
    async recentCount(action, since, scope) {
      log("recentCount", action, since, scope);
      return o.recent;
    },
    async audit(action, details) {
      log("audit", action, details);
      if (o.auditFails) throw new Error("audit down");
    },
    async createAuthUser(input) {
      log("createAuthUser", input);
      return o.create ?? { id: "new-user" };
    },
    async insertProfile(row) {
      log("insertProfile", row);
      return o.insert ?? "ok";
    },
    async deleteAuthUser(id) {
      log("deleteAuthUser", id);
      return o.deleteOk;
    },
    async updateAuthUser(id, attrs) {
      log("updateAuthUser", id, attrs);
      return o.updateOk;
    },
    async setProfile(id, patch) {
      log("setProfile", id, patch);
      return o.setProfile ?? "ok";
    },
    async revokeSessions(id) {
      log("revokeSessions", id);
      return o.revokeOk;
    },
    async unassignOpenOrders(id) {
      log("unassignOpenOrders", id);
      return 2;
    },
  };
  const names = () => calls.map((call) => call.name);
  const find = (name: string) => calls.filter((call) => call.name === name);
  return { ports, calls, names, find };
}

const MUTATIONS = ["createAuthUser", "insertProfile", "deleteAuthUser", "updateAuthUser", "setProfile", "revokeSessions", "audit", "unassignOpenOrders"];
const touchedAdmin = (names: string[]) => names.some((name) => MUTATIONS.includes(name));

describe("createTechnician", () => {
  const input = { fullName: "  محمد  ", email: "  Mohamed@Lab.TEST ", password: PASSWORD };

  it("غير المالك: مرفوض من غير أي نداء للـ admin", async () => {
    const fake = fakePorts({ owner: false });
    const result = await createTechnician(fake.ports, ACCESS, input);
    expect(result).toMatchObject({ ok: false, code: "forbidden" });
    expect(fake.names()).toEqual(["isOwner"]);
  });

  it("is_owner() هو أول نداء", async () => {
    const fake = fakePorts();
    await createTechnician(fake.ports, ACCESS, input);
    expect(fake.names()[0]).toBe("isOwner");
  });

  it("الباسورد أقل من 8: رفض قبل أي حاجة", async () => {
    const fake = fakePorts();
    const result = await createTechnician(fake.ports, ACCESS, { ...input, password: "short" });
    expect(result).toMatchObject({ ok: false, code: "invalid" });
    expect(touchedAdmin(fake.names())).toBe(false);
  });

  it("إيميل غلط: رفض", async () => {
    const fake = fakePorts();
    const result = await createTechnician(fake.ports, ACCESS, { ...input, email: "not-an-email" });
    expect(result).toMatchObject({ ok: false, code: "invalid" });
    expect(touchedAdmin(fake.names())).toBe(false);
  });

  it("وصل للحد: رسالة بالعدد والباقة، ومفيش حساب اتعمل", async () => {
    const fake = fakePorts({ active: 3 });
    const result = await createTechnician(fake.ports, ACCESS, input);
    expect(result).toMatchObject({ ok: false, code: "limit", message: "وصلت للحد (3 مستخدمين) في باقة الأساسية." });
    expect(touchedAdmin(fake.names())).toBe(false);
  });

  it("الحد مستخدم واحد: الرسالة بالمفرد", async () => {
    const fake = fakePorts({ active: 1 });
    const result = await createTechnician(fake.ports, { planName: "التجربة", usersLimit: 1 }, input);
    expect(result).toMatchObject({ ok: false, code: "limit", message: "وصلت للحد (1 مستخدم) في باقة التجربة." });
  });

  it("من غير حد (null) مفيش فحص عدّاد", async () => {
    const fake = fakePorts({ active: 999 });
    const result = await createTechnician(fake.ports, { planName: "المؤسسات", usersLimit: null }, input);
    expect(result).toMatchObject({ ok: true });
  });

  it("rate limit: المحاولات الكتير بتترفض قبل الـ audit والإنشاء", async () => {
    const fake = fakePorts({ recent: RATE.create.max });
    const result = await createTechnician(fake.ports, ACCESS, input);
    expect(result).toMatchObject({ ok: false, code: "rate" });
    expect(touchedAdmin(fake.names())).toBe(false);
  });

  it("الإيميل مستخدم: رسالة واضحة، ومفيش profile ولا معمل تاني", async () => {
    const fake = fakePorts({ create: { error: "exists" } });
    const result = await createTechnician(fake.ports, ACCESS, input);
    expect(result).toMatchObject({ ok: false, code: "exists", message: "الإيميل ده مستخدم." });
    expect(fake.names()).not.toContain("insertProfile");
  });

  it("فشل الـ profile: الحساب بيتمسح (rollback)", async () => {
    const fake = fakePorts({ insert: "failed" });
    const result = await createTechnician(fake.ports, ACCESS, input);
    expect(result).toMatchObject({ ok: false, code: "failed" });
    expect(fake.find("deleteAuthUser")[0]?.args).toEqual(["new-user"]);
  });

  it("الـ trigger رفض الحد: rollback ورسالة الحد", async () => {
    const fake = fakePorts({ insert: "limit" });
    const result = await createTechnician(fake.ports, ACCESS, input);
    expect(result).toMatchObject({ ok: false, code: "limit" });
    expect(fake.names()).toContain("deleteAuthUser");
  });

  it("فشل الـ audit: مفيش حساب بيتعمل", async () => {
    const fake = fakePorts({ auditFails: true });
    const result = await createTechnician(fake.ports, ACCESS, input);
    expect(result).toMatchObject({ ok: false, code: "audit" });
    expect(fake.names()).not.toContain("createAuthUser");
  });

  it("نجاح: الـ audit قبل الإنشاء، والإيميل lowercase، والمعمل من الـ ports بس", async () => {
    const fake = fakePorts();
    const result = await createTechnician(fake.ports, ACCESS, input);
    expect(result).toEqual({ ok: true, email: "mohamed@lab.test" });
    const names = fake.names();
    expect(names.indexOf("audit")).toBeLessThan(names.indexOf("createAuthUser"));
    expect(fake.find("createAuthUser")[0].args[0]).toMatchObject({ email: "mohamed@lab.test", fullName: "محمد" });
    expect(fake.find("insertProfile")[0].args[0]).toMatchObject({ id: "new-user", email: "mohamed@lab.test" });
  });

  it("الباسورد مش بيتسجّل في الـ audit", async () => {
    const fake = fakePorts();
    await createTechnician(fake.ports, ACCESS, input);
    const audits = JSON.stringify(fake.find("audit"));
    expect(audits).not.toContain(PASSWORD);
    expect(audits).toContain("team_create");
  });
});

describe("changeTechnicianPassword", () => {
  it("غير المالك: مرفوض", async () => {
    const fake = fakePorts({ owner: false });
    const result = await changeTechnicianPassword(fake.ports, { userId: TECH.id, password: PASSWORD });
    expect(result).toMatchObject({ ok: false, code: "forbidden" });
    expect(fake.names()).toEqual(["isOwner"]);
  });

  it("فني مش في فريق المالك (معمل تاني): مفيش تغيير", async () => {
    const fake = fakePorts();
    const result = await changeTechnicianPassword(fake.ports, { userId: "tech-of-another-lab", password: PASSWORD });
    expect(result).toMatchObject({ ok: false, code: "not_found" });
    expect(fake.names()).not.toContain("updateAuthUser");
    expect(fake.names()).not.toContain("audit");
  });

  it("المالك نفسه مش هدف: not_found", async () => {
    const fake = fakePorts();
    const result = await changeTechnicianPassword(fake.ports, { userId: OWNER.id, password: PASSWORD });
    expect(result).toMatchObject({ ok: false, code: "not_found" });
    expect(fake.names()).not.toContain("updateAuthUser");
  });

  it("باسورد قصير: رفض", async () => {
    const fake = fakePorts();
    const result = await changeTechnicianPassword(fake.ports, { userId: TECH.id, password: "123" });
    expect(result).toMatchObject({ ok: false, code: "invalid" });
    expect(touchedAdmin(fake.names())).toBe(false);
  });

  it("rate limit", async () => {
    const fake = fakePorts({ recent: RATE.password.max });
    const result = await changeTechnicianPassword(fake.ports, { userId: TECH.id, password: PASSWORD });
    expect(result).toMatchObject({ ok: false, code: "rate" });
    expect(fake.names()).not.toContain("updateAuthUser");
  });

  it("نجاح: audit ثم تغيير ثم فصل الجلسات، والباسورد مش في الـ audit", async () => {
    const fake = fakePorts();
    const result = await changeTechnicianPassword(fake.ports, { userId: TECH.id, password: PASSWORD });
    expect(result).toEqual({ ok: true, sessionsRevoked: true });
    const names = fake.names();
    expect(names.indexOf("audit")).toBeLessThan(names.indexOf("updateAuthUser"));
    expect(names.indexOf("updateAuthUser")).toBeLessThan(names.indexOf("revokeSessions"));
    expect(fake.find("updateAuthUser")[0].args).toEqual([TECH.id, { password: PASSWORD }]);
    const audits = JSON.stringify(fake.find("audit"));
    expect(audits).not.toContain(PASSWORD);
    expect(audits).toContain(TECH.id);
    expect(audits).toContain(TECH.email);
  });

  it("فشل فصل الجلسات: العملية نجحت بس بتتبلّغ", async () => {
    const fake = fakePorts({ revokeOk: false });
    const result = await changeTechnicianPassword(fake.ports, { userId: TECH.id, password: PASSWORD });
    expect(result).toEqual({ ok: true, sessionsRevoked: false });
  });

  it("فشل تغيير الباسورد في Auth: خطأ", async () => {
    const fake = fakePorts({ updateOk: false });
    const result = await changeTechnicianPassword(fake.ports, { userId: TECH.id, password: PASSWORD });
    expect(result).toMatchObject({ ok: false, code: "failed" });
    expect(fake.names()).not.toContain("revokeSessions");
  });
});

describe("suspendTechnician", () => {
  it("غير المالك: مرفوض", async () => {
    const fake = fakePorts({ owner: false });
    expect(await suspendTechnician(fake.ports, { userId: TECH.id })).toMatchObject({ ok: false, code: "forbidden" });
    expect(touchedAdmin(fake.names())).toBe(false);
  });

  it("فني من معمل تاني: not_found", async () => {
    const fake = fakePorts();
    expect(await suspendTechnician(fake.ports, { userId: "x" })).toMatchObject({ ok: false, code: "not_found" });
    expect(touchedAdmin(fake.names())).toBe(false);
  });

  it("إيقاف: audit، الحالة، الحظر، فصل الجلسات، فك الإسناد بالترتيب ده", async () => {
    const fake = fakePorts();
    expect(await suspendTechnician(fake.ports, { userId: TECH.id })).toEqual({ ok: true, sessionsRevoked: true, unassigned: 2 });
    expect(fake.names().filter((name) => MUTATIONS.includes(name))).toEqual(["audit", "setProfile", "updateAuthUser", "revokeSessions", "unassignOpenOrders"]);
    expect(fake.find("setProfile")[0].args).toEqual([TECH.id, { active: false }]);
    expect(fake.find("updateAuthUser")[0].args).toEqual([TECH.id, { banned: true }]);
  });
});

describe("activateTechnician", () => {
  it("وصل للحد: مفيش تفعيل", async () => {
    const fake = fakePorts({ active: 3 });
    const result = await activateTechnician(fake.ports, ACCESS, { userId: PAUSED.id });
    expect(result).toMatchObject({ ok: false, code: "limit" });
    expect(touchedAdmin(fake.names())).toBe(false);
  });

  it("تفعيل: الحالة الأول وبعدين فتح الحظر", async () => {
    const fake = fakePorts({ active: 1 });
    expect(await activateTechnician(fake.ports, ACCESS, { userId: PAUSED.id })).toEqual({ ok: true });
    expect(fake.find("setProfile")[0].args).toEqual([PAUSED.id, { active: true }]);
    expect(fake.find("updateAuthUser")[0].args).toEqual([PAUSED.id, { banned: false }]);
  });

  it("فشل فتح الحظر: الفني بيرجع موقوف", async () => {
    const fake = fakePorts({ active: 1, updateOk: false });
    const result = await activateTechnician(fake.ports, ACCESS, { userId: PAUSED.id });
    expect(result).toMatchObject({ ok: false, code: "failed" });
    expect(fake.find("setProfile").at(-1)?.args).toEqual([PAUSED.id, { active: false }]);
  });

  it("الـ trigger رفض الحد: رسالة الحد", async () => {
    const fake = fakePorts({ active: 1, setProfile: "limit" });
    expect(await activateTechnician(fake.ports, ACCESS, { userId: PAUSED.id })).toMatchObject({ ok: false, code: "limit" });
    expect(fake.names()).not.toContain("updateAuthUser");
  });
});

describe("removeTechnician", () => {
  it("غير المالك: مرفوض", async () => {
    const fake = fakePorts({ owner: false });
    expect(await removeTechnician(fake.ports, { userId: TECH.id })).toMatchObject({ ok: false, code: "forbidden" });
    expect(touchedAdmin(fake.names())).toBe(false);
  });

  it("من غير سجلات: بيتمسح، وبيتفصل قبل المسح", async () => {
    const fake = fakePorts();
    expect(await removeTechnician(fake.ports, { userId: TECH.id })).toEqual({ ok: true, mode: "deleted" });
    const names = fake.names();
    expect(names.indexOf("revokeSessions")).toBeLessThan(names.indexOf("deleteAuthUser"));
    expect(fake.find("audit").map((call) => call.args[0])).toEqual(["team_delete"]);
  });

  it("ليه سجلات (المسح فشل): أرشفة، الإيميل بيتحرر، والاسم مبيتلمسش", async () => {
    const fake = fakePorts({ deleteOk: false });
    const now = new Date("2026-11-30T12:00:00.000Z");
    const result = await removeTechnician(fake.ports, { userId: TECH.id }, () => now);
    expect(result).toEqual({ ok: true, mode: "archived" });
    const archive = fake.find("setProfile").find((call) => (call.args[1] as { archived_at?: string }).archived_at);
    expect(archive?.args[1]).toEqual({ active: false, archived_at: now.toISOString(), email: archivedEmail(TECH.id) });
    expect(JSON.stringify(fake.find("setProfile"))).not.toContain("full_name");
    expect(fake.find("updateAuthUser").at(-1)?.args).toEqual([TECH.id, { email: archivedEmail(TECH.id), banned: true }]);
    expect(fake.find("audit").map((call) => call.args[0])).toEqual(["team_delete", "team_archive"]);
  });

  it("فشل الأرشفة: خطأ", async () => {
    const fake = fakePorts({ deleteOk: false, setProfile: "failed" });
    expect(await removeTechnician(fake.ports, { userId: TECH.id })).toMatchObject({ ok: false, code: "failed" });
  });

  it("فني من معمل تاني: not_found", async () => {
    const fake = fakePorts();
    expect(await removeTechnician(fake.ports, { userId: "x" })).toMatchObject({ ok: false, code: "not_found" });
    expect(touchedAdmin(fake.names())).toBe(false);
  });
});

describe("isRateLimited", () => {
  it("بيتحجب عند الحد بالظبط", () => {
    expect(isRateLimited(RATE.password.max - 1, RATE.password)).toBe(false);
    expect(isRateLimited(RATE.password.max, RATE.password)).toBe(true);
  });
});

describe("فك إسناد الطلبات المفتوحة", () => {
  it("الإيقاف بيفك إسناد طلبات الفني المفتوحة", async () => {
    const fake = fakePorts();
    const result = await suspendTechnician(fake.ports, { userId: TECH.id });
    expect(result).toMatchObject({ ok: true, unassigned: 2 });
    expect(fake.find("unassignOpenOrders")[0].args).toEqual([TECH.id]);
  });

  it("المسح بيفك الإسناد قبل ما يمسح الحساب", async () => {
    const fake = fakePorts();
    await removeTechnician(fake.ports, { userId: TECH.id });
    const names = fake.names();
    expect(names.indexOf("unassignOpenOrders")).toBeGreaterThan(-1);
    expect(names.indexOf("unassignOpenOrders")).toBeLessThan(names.indexOf("deleteAuthUser"));
  });
});

describe("updateTechnicianPerms", () => {
  const perms = { createOrders: false, changeStatus: true, allOrders: false };

  it("غير المالك: مرفوض من غير أي تغيير", async () => {
    const fake = fakePorts({ owner: false });
    expect(await updateTechnicianPerms(fake.ports, { userId: TECH.id, perms })).toMatchObject({ ok: false, code: "forbidden" });
    expect(touchedAdmin(fake.names())).toBe(false);
  });

  it("المالك نفسه مش فني: مش موجود", async () => {
    const fake = fakePorts();
    expect(await updateTechnicianPerms(fake.ports, { userId: OWNER.id, perms })).toMatchObject({ ok: false, code: "not_found" });
  });

  it("بيكتب السجل الأول وبعدين الأعمدة", async () => {
    const fake = fakePorts();
    const result = await updateTechnicianPerms(fake.ports, { userId: TECH.id, perms });
    expect(result).toMatchObject({ ok: true });
    const names = fake.names();
    expect(names.indexOf("audit")).toBeLessThan(names.indexOf("setProfile"));
    expect(fake.find("setProfile")[0].args).toEqual([
      TECH.id,
      { can_create_orders: false, can_change_status: true, sees_all_orders: false },
    ]);
  });

  it("مفيش تغيير: مفيش كتابة", async () => {
    const fake = fakePorts();
    await updateTechnicianPerms(fake.ports, { userId: TECH.id, perms: { createOrders: true, changeStatus: true, allOrders: true } });
    expect(touchedAdmin(fake.names())).toBe(false);
  });

  it("السجل فشل: مفيش تغيير", async () => {
    const fake = fakePorts({ auditFails: true });
    expect(await updateTechnicianPerms(fake.ports, { userId: TECH.id, perms })).toMatchObject({ ok: false, code: "audit" });
    expect(fake.find("setProfile")).toHaveLength(0);
  });
});

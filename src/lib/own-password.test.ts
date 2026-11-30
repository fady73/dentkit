import { describe, expect, it } from "vitest";
import { changeOwnPassword, type OwnPasswordPorts } from "./own-password";
import { RATE } from "./team-service";

const CURRENT = "old-password-1";
const NEXT = "New-Password-2";

function ports(overrides: Partial<{ failed: number; verify: boolean; auditFails: boolean; update: { ok: true } | { ok: false; weak?: string } }> = {}) {
  const calls: { name: string; args: unknown[] }[] = [];
  const o = { failed: 0, verify: true, auditFails: false, update: { ok: true } as { ok: true } | { ok: false; weak?: string }, ...overrides };
  const impl: OwnPasswordPorts = {
    async failedCount() {
      calls.push({ name: "failedCount", args: [] });
      return o.failed;
    },
    async verifyCurrent(current) {
      calls.push({ name: "verifyCurrent", args: [current] });
      return o.verify;
    },
    async audit(action, details) {
      calls.push({ name: "audit", args: [action, details] });
      if (o.auditFails) throw new Error("down");
    },
    async updatePassword(password) {
      calls.push({ name: "updatePassword", args: [password] });
      return o.update;
    },
  };
  return { impl, calls, names: () => calls.map((call) => call.name) };
}

describe("changeOwnPassword", () => {
  const input = { current: CURRENT, password: NEXT, confirm: NEXT };

  it("نجاح: audit قبل التغيير، والباسورد مش في الـ audit", async () => {
    const fake = ports();
    expect(await changeOwnPassword(fake.impl, input)).toEqual({ ok: true });
    expect(fake.names().indexOf("audit")).toBeLessThan(fake.names().indexOf("updatePassword"));
    const audits = JSON.stringify(fake.calls.filter((call) => call.name === "audit"));
    expect(audits).not.toContain(NEXT);
    expect(audits).not.toContain(CURRENT);
  });

  it("باسورد قصير أو مش متطابق أو نفس القديمة: رفض من غير أي نداء", async () => {
    for (const bad of [
      { ...input, password: "short", confirm: "short" },
      { ...input, confirm: "different-123" },
      { current: NEXT, password: NEXT, confirm: NEXT },
      { ...input, current: "" },
    ]) {
      const fake = ports();
      const result = await changeOwnPassword(fake.impl, bad);
      expect(result.ok).toBe(false);
      expect(fake.calls).toHaveLength(0);
    }
  });

  it("القديمة غلط: بتتسجّل محاولة فاشلة ومفيش تغيير", async () => {
    const fake = ports({ verify: false });
    const result = await changeOwnPassword(fake.impl, input);
    expect(result).toEqual({ ok: false, error: "كلمة المرور الحالية غلط." });
    expect(fake.calls.find((call) => call.name === "audit")?.args[0]).toBe("team_password_self_failed");
    expect(fake.names()).not.toContain("updatePassword");
  });

  it("rate limit: بعد المحاولات الغلط بيتحجب من غير ما يجرّب القديمة", async () => {
    const fake = ports({ failed: RATE.ownPasswordFailed.max });
    const result = await changeOwnPassword(fake.impl, input);
    expect(result.ok).toBe(false);
    expect(fake.names()).not.toContain("verifyCurrent");
  });

  it("فشل الـ audit: الباسورد مش بيتغيّر", async () => {
    const fake = ports({ auditFails: true });
    const result = await changeOwnPassword(fake.impl, input);
    expect(result.ok).toBe(false);
    expect(fake.names()).not.toContain("updatePassword");
  });

  it("باسورد ضعيف من Auth: رسالة", async () => {
    const fake = ports({ update: { ok: false, weak: "too common" } });
    expect(await changeOwnPassword(fake.impl, input)).toEqual({ ok: false, error: "كلمة المرور ضعيفة: too common" });
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TRIAL_DAYS, effectivePlan } from "./plans";
import { planSubscriptionExpiring } from "./notify-scheduled";
import { buildNotification } from "./notify-templates";

const TODAY = "2026-03-10";

describe("تجربة 14 يوم وقفل الحساب (بعد migration 056)", () => {
  it("في التجربة: شغّال، وبيعرف إنه في تجربة وفاضل كام يوم", () => {
    const access = effectivePlan("pro", "2026-03-20", TODAY, "2026-03-20");
    expect(access).toMatchObject({ plan: "pro", onTrial: true, locked: false, daysLeft: 10 });
  });

  it("التجربة خلصت من غير اشتراك: مقفول", () => {
    const access = effectivePlan("pro", "2026-03-09", TODAY, "2026-03-09");
    expect(access).toMatchObject({ locked: true, onTrial: false });
  });

  it("اشترك: تاريخ الانتهاء اتغيّر فمبقاش تجربة", () => {
    const access = effectivePlan("pro", "2026-04-20", TODAY, "2026-03-20");
    expect(access).toMatchObject({ onTrial: false, locked: false });
  });

  it("الاشتراك المدفوع خلص: مقفول", () => {
    expect(effectivePlan("pro", "2026-03-01", TODAY, "2026-01-15").locked).toBe(true);
  });

  it("الباقة المجانية القديمة (trial) مقفولة", () => {
    expect(effectivePlan("trial", null, TODAY, null).locked).toBe(true);
  });

  it("قبل migration 056 (العمود مش موجود): السلوك القديم ومفيش قفل", () => {
    expect(effectivePlan("trial", null, TODAY).locked).toBe(false);
    expect(effectivePlan("pro", "2026-03-01", TODAY).locked).toBe(false);
  });

  it("عدد أيام التجربة بيطابق الـ migration", () => {
    const sql = readFileSync(join(__dirname, "../../supabase/migrations/056_trial_14_days.sql"), "utf8");
    expect(sql).toContain(`::date + ${TRIAL_DAYS}`);
  });
});

describe("تنبيه نهاية التجربة", () => {
  it("المعمل في التجربة بياخد رسالة التجربة، والمشترك رسالة الاشتراك", () => {
    const [trial, paid] = planSubscriptionExpiring(
      [
        { id: "a", plan: "pro", plan_expires_at: "2026-03-12", trial_ends_at: "2026-03-12" },
        { id: "b", plan: "pro", plan_expires_at: "2026-03-12", trial_ends_at: "2026-01-01" },
      ],
      TODAY,
    );
    expect(buildNotification(trial.kind, trial.params ?? {}, "owner")?.title).toBe("التجربة المجانية قرّبت تخلص");
    expect(buildNotification(paid.kind, paid.params ?? {}, "owner")?.title).toBe("اشتراكك قرّب يخلص");
  });
});

describe("عدد المعامل في الصفحة الرئيسية", () => {
  it("بيتقرّب لتحت ومبيظهرش لو قليل", async () => {
    const { labsBadge } = await import("./landing-stats");
    expect(labsBadge(null)).toBeNull();
    expect(labsBadge(4)).toBeNull();
    expect(labsBadge(5)).toBe("+5");
    expect(labsBadge(17)).toBe("+15");
    expect(labsBadge(20)).toBe("+20");
  });
});

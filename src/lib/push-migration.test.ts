import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(join(process.cwd(), "supabase/migrations/040_lab_push.sql"), "utf8");

const STAFF_KINDS = ["new_order", "due_digest", "password_changed", "order_assigned"];
const OWNER_KINDS = [
  "doctor_order",
  "order_unconfirmed",
  "tech_status",
  "payment_transfer",
  "dues_overdue",
  "plan_limit",
  "subscription_expiring",
  "lab_suspended",
];

describe("migration 040 (lab push)", () => {
  it("بيقفل التوكنات: مفيش select لعمود token ولا insert/update للمستخدم", () => {
    const grants = sql.match(/grant [^;]*on public\.lab_push_tokens to authenticated;/g) ?? [];
    expect(grants.length).toBeGreaterThan(0);
    for (const g of grants) {
      expect(g, g).not.toMatch(/\btoken\b/);
      expect(g, g).not.toMatch(/\b(insert|update)\b/i);
    }
    expect(sql).toMatch(/revoke all on public\.lab_push_tokens from anon, authenticated, public/);
  });

  it("دوال التسجيل والتنضيف لـ service_role بس", () => {
    for (const fn of [
      "lab_push_register(uuid, text, text, text)",
      "lab_push_unregister(uuid, text)",
      "lab_push_cleanup()",
    ]) {
      expect(sql).toContain(`revoke all on function public.${fn} from public, anon, authenticated;`);
      expect(sql).toContain(`grant execute on function public.${fn} to service_role;`);
    }
  });

  it("المستخدم يعدّل read_at بس ومايقرا حالة الإرسال", () => {
    expect(sql).toMatch(/grant update \(read_at\) on public\.lab_notifications to authenticated;/);
    const sel = sql.match(/grant select \(([^)]*)\)\s+on public\.lab_notifications to authenticated;/);
    expect(sel).not.toBeNull();
    expect(sel![1]).not.toMatch(/push_state|push_error|push_attempts|dedupe_key/);
    expect(sql).not.toMatch(/grant (insert|delete)[^;]*lab_notifications/i);
  });

  it("الأنواع في check الإشعارات والتفضيلات مطابقة للقائمة", () => {
    const kinds = [...STAFF_KINDS, ...OWNER_KINDS];
    const lists = [...sql.matchAll(/kind in \(([^)]*)\)/g)].map((m) => m[1]);
    const withAll = lists.filter((l) => kinds.every((k) => l.includes(`'${k}'`)));
    expect(withAll.length).toBeGreaterThanOrEqual(2);
    for (const l of withAll) {
      expect([...l.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...kinds].sort());
    }
    const staff = sql.match(/select p_kind in \(([^)]*)\)/);
    expect([...staff![1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...STAFF_KINDS].sort());
  });

  it("الرابط داخلي بس", () => {
    expect(sql).toMatch(/url ~ '\^\/\[\^\/\\\\\]'/);
  });
});

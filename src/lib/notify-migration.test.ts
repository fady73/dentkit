import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STAFF_KINDS } from "./notify-templates";

const sql = readFileSync(join(process.cwd(), "supabase/migrations/045_notify_dispatch.sql"), "utf8");
const check = readFileSync(join(process.cwd(), "supabase/checks/045_notify_dispatch.sql"), "utf8");

describe("migration 045 (notify dispatch)", () => {
  it("claim لـ service_role بس و SECURITY DEFINER بـ search_path", () => {
    const fn = sql.match(/create or replace function public\.lab_notifications_claim[\s\S]*?\$\$;/);
    expect(fn).not.toBeNull();
    expect(fn![0]).toMatch(/security definer/);
    expect(fn![0]).toMatch(/set search_path = public/);
    expect(sql).toContain("revoke all on function public.lab_notifications_claim(integer) from public, anon, authenticated;");
    expect(sql).toContain("grant execute on function public.lab_notifications_claim(integer) to service_role;");
  });

  it("الحجز آمن للتزامن وبيحد المحاولات والدفعة", () => {
    expect(sql).toMatch(/for update skip locked/);
    expect(sql).toMatch(/push_attempts < 3/);
    expect(sql).toMatch(/least\(coalesce\(p_limit, 20\), 100\)/);
    expect(sql).toMatch(/push_attempts = n\.push_attempts \+ 1/);
  });

  it("idempotent: كل حاجة if not exists أو create or replace، ومفيش drop للجداول", () => {
    expect(sql).toMatch(/add column if not exists push_claimed_at/);
    expect(sql).toMatch(/add column if not exists push_next_at/);
    expect(sql).not.toMatch(/drop (table|column)/i);
    expect(sql).not.toMatch(/\bcreate (table|index) (?!if not exists)/i);
  });

  it("مفيش صلاحيات جديدة للمستخدم على أعمدة التتبع", () => {
    expect(sql).not.toMatch(/grant [^;]*(push_claimed_at|push_next_at)/i);
    const code = sql
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    expect(code).not.toMatch(/pg_net|net\.http/i);
  });

  it("doctor_order اتضاف لأنواع الطاقم وبيفضل بيروح للمالك لو من غير user_id", () => {
    const staff = sql.match(/select p_kind in \(([^)]*)\)/);
    expect([...staff![1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...STAFF_KINDS].sort());
    expect(sql).toMatch(/new\.kind = 'doctor_order' or not public\.lab_notif_kind_staff_ok\(new\.kind\)/);
  });

  it("ملف الفحص بيتراجع ومرقّم", () => {
    expect(check).toMatch(/^begin;/m);
    expect(check.trim().endsWith("rollback;")).toBe(true);
    expect(check).not.toMatch(/\bcommit;/);
    expect(check).toContain("lab_notifications_claim");
  });
});

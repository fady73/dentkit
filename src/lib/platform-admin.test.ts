import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { checkPlatformAdmin } from "./platform-admin-check";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

function clientReturning(result: { data: unknown; error: { code?: string; message?: string } | null }) {
  return { rpc: async () => result } as unknown as SupabaseClient;
}

describe("checkPlatformAdmin", () => {
  it("true من الدالة = أدمن", async () => {
    expect(await checkPlatformAdmin(clientReturning({ data: true, error: null }), "x@example.com")).toBe(true);
  });

  it("false أو null من الدالة = مش أدمن حتى لو الإيميل هو إيميل المالك", async () => {
    expect(await checkPlatformAdmin(clientReturning({ data: false, error: null }), "fadykhayrat@gmail.com")).toBe(false);
    expect(await checkPlatformAdmin(clientReturning({ data: null, error: null }), "fadykhayrat@gmail.com")).toBe(false);
  });

  it("خطأ عادي (مش 'الدالة مش موجودة') = مش أدمن، من غير رجوع للإيميل", async () => {
    const error = { code: "XX000", message: "boom" };
    expect(await checkPlatformAdmin(clientReturning({ data: null, error }), "fadykhayrat@gmail.com")).toBe(false);
  });

  it("قبل migration 035 (الدالة مش موجودة) بس إيميل المالك بيعدّي", async () => {
    const error = { code: "PGRST202", message: "Could not find the function public.is_platform_admin" };
    expect(await checkPlatformAdmin(clientReturning({ data: null, error }), "FadyKhayrat@gmail.com")).toBe(true);
    expect(await checkPlatformAdmin(clientReturning({ data: null, error }), "other@example.com")).toBe(false);
    expect(await checkPlatformAdmin(clientReturning({ data: null, error }), null)).toBe(false);
  });
});

describe("migration 035", () => {
  const sql = read("supabase/migrations/035_platform_admin.sql");

  it("مفيش policy على platform_admins ولا audit_log، وصلاحيات anon/authenticated مسحوبة", () => {
    expect(sql).not.toMatch(/create policy[^;]*(platform_admins|audit_log)/i);
    expect(sql).toMatch(/revoke all on public\.platform_admins from anon, authenticated/i);
    expect(sql).toMatch(/revoke all on public\.audit_log from anon, authenticated/i);
    expect(sql).toMatch(/alter table public\.platform_admins enable row level security/i);
    expect(sql).toMatch(/alter table public\.audit_log enable row level security/i);
  });

  it("audit_log لا يتعدّل ولا يتمسح ولا يتفضّى", () => {
    expect(sql).toMatch(/before update or delete on public\.audit_log/i);
    expect(sql).toMatch(/before truncate on public\.audit_log/i);
  });

  it("platform_lab_stats لـ service_role بس وبترجّع أرقام (من غير أسماء مرضى ولا أسعار)", () => {
    expect(sql).toMatch(/revoke all on function public\.platform_lab_stats\(\) from public, anon, authenticated/i);
    expect(sql).toMatch(/grant execute on function public\.platform_lab_stats\(\) to service_role/i);
    const body = /function public\.platform_lab_stats\(\)[\s\S]*?\$\$;/i.exec(sql)?.[0] ?? "";
    expect(body.length).toBeGreaterThan(200);
    expect(body).not.toMatch(/patient_name|price|amount|doctors|payments/i);
  });

  it("الإيقاف بيتفرض في الداتابيز: المالك ما يفكّوش، والطلبات بتتمنع", () => {
    expect(sql).toMatch(/suspended_at is distinct from old\.suspended_at/i);
    expect(sql).toMatch(/lab_suspended/);
    expect(sql).toMatch(/before insert on public\.orders/i);
  });

  it("بيضيف أدمن المنصة من الإيميل", () => {
    expect(sql).toMatch(/insert into public\.platform_admins[\s\S]*fadykhayrat@gmail\.com/i);
  });
});

describe("حماية /admin في الكود", () => {
  it("كل server action في admin/actions.ts بتنادي requirePlatformAdmin بنفسها", () => {
    const source = read("src/app/admin/actions.ts");
    const parts = source.split(/export async function /).slice(1);
    expect(parts.length).toBeGreaterThanOrEqual(8);
    for (const part of parts) {
      const name = /^(\w+)/.exec(part)?.[1];
      expect(part, `${name} لازم تنادي requirePlatformAdmin`).toMatch(/await requirePlatformAdmin\(\)/);
    }
  });

  it("الـ proxy بيرجّع 404 لـ /admin قبل redirect تسجيل الدخول", () => {
    const proxy = read("src/proxy.ts");
    const adminCheck = proxy.indexOf('pathname === "/admin"');
    const loginRedirect = proxy.indexOf("if (!user && !isPublic(pathname))");
    expect(adminCheck).toBeGreaterThan(0);
    expect(adminCheck).toBeLessThan(loginRedirect);
    expect(proxy).toMatch(/NextResponse\.rewrite\(new URL\("\/admin-not-found"/);
  });

  it("صفحات الأدمن كلها بتتحمي، ومفيش اعتماد على PLATFORM_ADMIN_EMAILS", () => {
    for (const file of [
      "src/app/admin/page.tsx",
      "src/app/admin/audit/page.tsx",
      "src/app/admin/labs/[id]/page.tsx",
      "src/app/admin/labs/[id]/support/page.tsx",
      "src/app/admin/support/page.tsx",
      "src/app/admin/support/[id]/page.tsx",
    ]) {
      expect(read(file), file).toMatch(/requirePlatformAdmin\(\)/);
    }
    expect(read("src/lib/platform-admin.ts")).not.toMatch(/PLATFORM_ADMIN_EMAILS/);
    expect(read("src/lib/platform-admin-check.ts")).not.toMatch(/PLATFORM_ADMIN_EMAILS/);
  });

  it("صفحة الدعم الفني بتطلب سجل فتح حديث ولا بتعرض أسعار", () => {
    const page = read("src/app/admin/labs/[id]/support/page.tsx");
    expect(page).toMatch(/support_view_open/);
    expect(page).not.toMatch(/price|amount|payments/i);
  });

  it("الباسورد مبيتسجّلش في audit_log", () => {
    const actions = read("src/app/admin/actions.ts");
    const block = /password_reset[\s\S]*?back\);/.exec(actions)?.[0] ?? "";
    expect(block).not.toMatch(/password[,:}]/);
  });
});

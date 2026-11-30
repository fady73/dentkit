import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const sources = walk(join(root, "src")).filter((file) => /\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file));
const usesClient = (file: string) => /^\s*["']use client["']/.test(readFileSync(file, "utf8"));

describe("الدعوة اتشالت", () => {
  it("مفيش inviteUserByEmail ولا إعادة دعوة ولا type=invite في الكود", () => {
    for (const file of sources) {
      const code = readFileSync(file, "utf8");
      expect(code, file).not.toMatch(/inviteUserByEmail|resendInvite|type === "invite"/);
    }
  });

  it("مفيش تغيير دور من واجهة المعمل (المالك الواحد بيتغيّر من /admin بس)", () => {
    for (const file of sources.filter((f) => !f.includes(`${join("src", "app", "admin")}`))) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/changeUserRole/);
    }
  });
});

describe("مفتاح الـ service role على السيرفر بس", () => {
  it("أي ملف 'use client' ما بيستوردش admin client ولا team-ports ولا بيذكر المفتاح", () => {
    for (const file of sources.filter(usesClient)) {
      const code = readFileSync(file, "utf8");
      expect(code, file).not.toMatch(/supabase\/admin|team-ports|SERVICE_ROLE|createAdminClient/);
    }
  });

  it("المفتاح مش بيتسمّى NEXT_PUBLIC_", () => {
    for (const file of sources) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/NEXT_PUBLIC_[A-Z_]*SERVICE_ROLE/);
    }
  });

  it("actions الفريق ما بتاخدش lab_id من الفورم، والمعمل من الجلسة بس", () => {
    const code = read("src/app/(app)/users/actions.ts");
    expect(code).not.toMatch(/get\("lab_id"\)|text\(formData, "lab_id"\)/);
    expect(code).toMatch(/labId: ctx\.lab\.id/);
  });

  it("changeMyPassword بياخد الحساب من الجلسة، مفيش user_id من الفورم", () => {
    const code = read("src/app/(app)/settings/actions.ts");
    const body = /export async function changeMyPassword[\s\S]*?\n}\n/.exec(code)?.[0] ?? "";
    expect(body.length).toBeGreaterThan(200);
    expect(body).not.toMatch(/user_id|updateUserById/);
  });
});

describe("migration 039", () => {
  const sql = read("supabase/migrations/039_team_accounts.sql");

  it("الدور والحالة والمعمل والإيميل والأرشفة من السيرفر بس", () => {
    const body = /function public\.profiles_lock_role\(\)[\s\S]*?\$\$;/i.exec(sql)?.[0] ?? "";
    expect(body).toMatch(/auth\.uid\(\) is null/);
    for (const column of ["role", "lab_id", "active", "archived_at", "email"]) {
      expect(body).toContain(`new.${column} is distinct from old.${column}`);
    }
    expect(body).toMatch(/team_changes_server_only/);
  });

  it("المسح من الـ API مقفول", () => {
    expect(sql).toMatch(/drop policy if exists profiles_delete_owner on public\.profiles/i);
    expect(sql).not.toMatch(/create policy[^;]*profiles_delete/i);
  });

  it("فصل الجلسات ونقل الملكية لـ service_role بس", () => {
    expect(sql).toMatch(/revoke all on function public\.team_revoke_sessions\(uuid\) from public, anon, authenticated/i);
    expect(sql).toMatch(/grant execute on function public\.team_revoke_sessions\(uuid\) to service_role/i);
    expect(sql).toMatch(/revoke all on function public\.platform_change_lab_owner\(uuid, uuid\) from public, anon, authenticated/i);
    expect(sql).toMatch(/grant execute on function public\.platform_change_lab_owner\(uuid, uuid\) to service_role/i);
  });

  it("team_members للمالك بس ومقيّدة بمعمله ومن غير المؤرشفين", () => {
    const body = /function public\.team_members\(\)[\s\S]*?\$\$;/i.exec(sql)?.[0] ?? "";
    expect(body).toMatch(/public\.is_owner\(\)/);
    expect(body).toMatch(/p\.lab_id = public\.current_lab_id\(\)/);
    expect(body).toMatch(/p\.archived_at is null/);
    expect(sql).toMatch(/revoke all on function public\.team_members\(\) from public, anon/i);
  });
});

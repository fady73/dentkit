import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { checkPlatformAdmin } from "@/lib/platform-admin-check";

export type PlatformAdmin = { userId: string; email: string };

// المستخدم الحالي لو هو أدمن منصة (من جدول platform_admins)، وإلا null. مرة واحدة في الطلب.
export const currentPlatformAdmin = cache(async (): Promise<PlatformAdmin | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const email = typeof claims.email === "string" ? claims.email : "";
  return (await checkPlatformAdmin(supabase, email)) ? { userId: claims.sub, email } : null;
});

/**
 * بوابة كل صفحة وكل action في /admin. أي حد مش أدمن (حتى غير مسجّل) بياخد 404.
 * كل action لازم تناديها بنفسها، مش بس الـ layout، عشان server actions ممكن تتنادى من برّه الصفحة.
 */
export async function requirePlatformAdmin() {
  const admin = await currentPlatformAdmin();
  if (!admin) notFound();
  if (!hasAdminKey()) throw new Error("SUPABASE_SERVICE_ROLE_KEY مش موجود");
  return { ...admin, db: createAdminClient() };
}

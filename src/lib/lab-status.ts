import type { SupabaseClient } from "@supabase/supabase-js";

// هل المعمل موقوف من أدمن المنصة؟ لو العمود لسه مش موجود (migration 035) بنرجّع false.
export async function isLabSuspended(db: SupabaseClient, labId: string): Promise<boolean> {
  const { data, error } = await db.from("labs").select("suspended_at").eq("id", labId).maybeSingle();
  if (error || !data) return false;
  return Boolean((data as { suspended_at?: string | null }).suspended_at);
}

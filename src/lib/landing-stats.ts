import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";

/** أقل عدد نعرضه في الصفحة الرئيسية. تحته الجملة بتختفي بدل ما تبان صغيرة */
export const MIN_LABS_TO_SHOW = 5;

/** بنقرّب لتحت لأقرب 5 ونكتب "+": 17 معمل بتظهر "+15". الرقم عمره ما يبقى أكبر من الحقيقي */
export function labsBadge(count: number | null): string | null {
  if (count === null || count < MIN_LABS_TO_SHOW) return null;
  return `+${Math.floor(count / 5) * 5}`;
}

// عدد المعامل اللي استخدمت البرنامج فعلًا: سجّلت طلب واحد على الأقل ومش موقوفة.
// null لو مفيش مفتاح service role أو الاستعلام فشل (الجملة بتختفي ساعتها).
export async function activeLabsCount(): Promise<number | null> {
  if (!hasAdminKey()) return null;
  try {
    const { count, error } = await createAdminClient()
      .from("labs")
      .select("id, orders!inner(id)", { count: "exact", head: true })
      .is("suspended_at", null);
    return error ? null : (count ?? null);
  } catch {
    return null;
  }
}

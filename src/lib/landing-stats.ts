import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";

/** أقل عدد نعرضه في الصفحة الرئيسية. تحته الجملة بتختفي بدل ما تبان صغيرة */
export const MIN_LABS_TO_SHOW = 18;

/** بنعرض العدد الحقيقي للمعامل، من غير تقريب أو زيادة وهمية */
export function labsBadge(count: number | null): string | null {
  if (count === null || count < MIN_LABS_TO_SHOW) return null;
  return String(count);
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

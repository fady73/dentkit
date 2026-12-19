import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";

/** أقل عدد نعرضه في الصفحة الرئيسية. تحته الجملة بتختفي بدل ما تبان صغيرة */
export const MIN_LABS_TO_SHOW = 15;

/** بنعرض العدد الحقيقي للمعامل، من غير تقريب أو زيادة وهمية */
export function labsBadge(count: number | null): string | null {
  if (count === null || count < MIN_LABS_TO_SHOW) return null;
  return `${count} ${count === 1 ? "معمل" : "معامل"}`;
}



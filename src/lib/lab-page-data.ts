import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";
import { SLUG_MAX, SLUG_PATTERN, parsePublicLabPage, type PublicLabPage } from "@/lib/lab-page";

// null لو الصفحة مش موجودة أو مش منشورة أو المعمل موقوف أو الباقة مش بتفتحها (الـ RPC بيقرر).
export const loadPublicLabPage = cache(async (slug: string): Promise<PublicLabPage | null> => {
  if (!SLUG_PATTERN.test(slug) || slug.length > SLUG_MAX) return null;
  const { data, error } = await createPublicClient().rpc("get_public_lab_page", { p_slug: slug });
  if (error) {
    console.error("[lab-page] get_public_lab_page", error.message);
    return null;
  }
  return parsePublicLabPage(data, process.env.NEXT_PUBLIC_SUPABASE_URL);
});

export type LabPagePreview = PublicLabPage & { isPublished: boolean; planOk: boolean };

// معاينة المالك لصفحته (حتى لو مش منشورة). null لو مش مالك أو مفيش صفحة.
export const loadOwnLabPagePreview = cache(async (): Promise<LabPagePreview | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_lab_page_preview");
  if (error || !data) return null;
  const page = parsePublicLabPage(data, process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (!page) return null;
  const raw = data as Record<string, unknown>;
  return { ...page, isPublished: raw.is_published === true, planOk: raw.plan_ok === true };
});

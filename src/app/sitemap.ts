import type { MetadataRoute } from "next";
import { createPublicClient } from "@/lib/supabase/public";

const ORIGIN = "https://dentkit.app";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [{ url: ORIGIN, changeFrequency: "monthly", priority: 1 }];
  try {
    // صفحات المعامل المنشورة بس (الـ RPC بيفلتر الباقة والإيقاف)
    const { data, error } = await createPublicClient().rpc("list_public_lab_slugs");
    if (error) throw error;
    for (const row of (data ?? []) as { slug: string; updated_at: string | null }[]) {
      entries.push({
        url: `${ORIGIN}/l/${row.slug}`,
        lastModified: row.updated_at ?? undefined,
        changeFrequency: "weekly",
        priority: 0.6,
      });
    }
  } catch (error) {
    console.error("[sitemap] list_public_lab_slugs", error instanceof Error ? error.message : error);
  }
  return entries;
}

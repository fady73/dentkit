import { createClient } from "@/lib/supabase/server";
import type { CatalogRow, WorkTypeRow } from "@/lib/types";
import { isUnitType, one, type UnitType } from "@/lib/domain/pricing";

// أنواع الشغل (الأسماء والحساب بس). الفني بيشوفها كلها، من غير أسعار.
export async function getCatalog(): Promise<CatalogRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("work_types")
    .select("code, name, is_active, sort_order, unit_type, include_pontics")
    .order("sort_order");
  return (data ?? []).map((row) => ({
    code: row.code as string,
    name: row.name as string,
    active: Boolean(row.is_active),
    sort: Number(row.sort_order ?? 0),
    unit_type: (isUnitType(row.unit_type) ? row.unit_type : "per_tooth") as UnitType,
    include_pontics: Boolean(row.include_pontics),
  }));
}

// أنواع الشغل مع السعر الافتراضي. الـ RLS بيرجّع السعر فاضي لغير صاحب المعمل.
export async function getWorkTypes(): Promise<WorkTypeRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("work_types")
    .select("code, name, is_active, sort_order, unit_type, include_pontics, work_type_pricing(default_price)")
    .order("sort_order");
  return (data ?? []).map((row) => {
    const pricing = one<{ default_price: number | string | null }>(row.work_type_pricing);
    return {
      code: row.code as string,
      name: row.name as string,
      active: Boolean(row.is_active),
      sort: Number(row.sort_order ?? 0),
      unit_type: (isUnitType(row.unit_type) ? row.unit_type : "per_tooth") as UnitType,
      include_pontics: Boolean(row.include_pontics),
      default_price: Number(pricing?.default_price ?? 0),
    };
  });
}

export function catalogNames(catalog: { code: string; name: string }[]): Record<string, string> {
  return Object.fromEntries(catalog.map((item) => [item.code, item.name]));
}

import type { SupabaseClient } from "@supabase/supabase-js";

export type Assignee = { id: string; name: string; role: "owner" | "technician" };

type ProfileRow = {
  id: string;
  full_name: string | null;
  role: string;
  active: boolean | null;
  archived_at?: string | null;
};

/** اللي ينفع الطلب يتسند له: مالك أو فني، شغّال وغير مؤرشف (نفس قاعدة الـ DB trigger) */
export function toAssignees(rows: readonly ProfileRow[]): Assignee[] {
  return rows
    .filter((p) => (p.role === "owner" || p.role === "technician") && p.active === true && !p.archived_at)
    .map((p) => ({ id: p.id, name: p.full_name?.trim() || "بدون اسم", role: p.role as Assignee["role"] }))
    .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name, "ar") : a.role === "technician" ? -1 : 1));
}

/** قايمة المسند لهم لمعمل المستخدم الحالي (بالـ RLS: المالك بس بيشوف الفريق كله) */
export async function loadAssignees(supabase: SupabaseClient): Promise<Assignee[]> {
  const { data, error } = await supabase.from("profiles").select("id, full_name, role, active, archived_at");
  if (error) {
    // archived_at ممكن مايكونش موجود لو 039 متطبقتش
    const retry = await supabase.from("profiles").select("id, full_name, role, active");
    return toAssignees((retry.data ?? []) as ProfileRow[]);
  }
  return toAssignees((data ?? []) as ProfileRow[]);
}

import type { SupabaseClient } from "@supabase/supabase-js";

// الفني ما بيقراش جدول doctors (موبايل وعنوان وportal_token). بيقرا id والاسم بس من doctors_directory.
// صاحب المعمل بيقرا doctors عادي. الدوال دي بتشتغل للكل.

export type DirectoryDoctor = { id: string; name: string };

export async function listDoctorDirectory(supabase: SupabaseClient, search = ""): Promise<DirectoryDoctor[]> {
  let query = supabase.from("doctors_directory").select("id, name").order("name");
  const term = search.replace(/[%_,()]/g, "").trim();
  if (term) query = query.ilike("name", `%${term}%`);
  const { data } = await query;
  return (data ?? []) as DirectoryDoctor[];
}

export async function getDirectoryDoctor(supabase: SupabaseClient, id: string): Promise<DirectoryDoctor | null> {
  const { data } = await supabase.from("doctors_directory").select("id, name").eq("id", id).maybeSingle();
  return (data as DirectoryDoctor | null) ?? null;
}

type RowWithDoctor = { doctor_id: string; doctor?: unknown };

function embeddedDoctor(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

// لما الـ embed `doctor:doctors(...)` يرجع null (الفني)، بنكمّل الاسم من الـ directory.
export async function fillMissingDoctors<T extends RowWithDoctor>(supabase: SupabaseClient, rows: T[]): Promise<T[]> {
  const ids = [...new Set(rows.filter((row) => !embeddedDoctor(row.doctor)).map((row) => row.doctor_id))].filter(Boolean);
  if (!ids.length) return rows;
  const { data } = await supabase.from("doctors_directory").select("id, name").in("id", ids);
  const names = new Map(((data ?? []) as DirectoryDoctor[]).map((doctor) => [doctor.id, doctor.name]));
  return rows.map((row) => {
    if (embeddedDoctor(row.doctor)) return row;
    const name = names.get(row.doctor_id);
    return { ...row, doctor: name ? { id: row.doctor_id, name, clinic: null } : null };
  });
}

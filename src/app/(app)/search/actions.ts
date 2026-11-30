"use server";

import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { orderCode } from "@/lib/types";
import { seesMoney } from "@/lib/domain/status";
import { fillMissingDoctors, listDoctorDirectory } from "@/lib/doctor-directory";

export type SearchResults = {
  orders: { id: string; code: string; patient: string; doctor: string; status: string; cancelled: boolean }[];
  doctors: { id: string; name: string; clinic: string | null }[];
};

const EMPTY: SearchResults = { orders: [], doctors: [] };

// بحث سريع للـ Ctrl+K: رقم طلب، اسم مريض، أو اسم دكتور/عيادة (RLS بتحصر النتايج على المعمل).
// الفني بيدوّر في اسم الدكتور بس من doctors_directory.
export async function searchAll(raw: string): Promise<SearchResults> {
  const ctx = await requireSession();
  const q = raw.replace(/[,()%*\\]/g, " ").trim().slice(0, 60);
  if (!q) return EMPTY;

  const supabase = await createClient();
  let doctors: { id: string; name: string; clinic: string | null }[];
  if (seesMoney(ctx.role)) {
    const { data } = await supabase
      .from("doctors")
      .select("id, name, clinic")
      .or(`name.ilike.%${q}%,clinic.ilike.%${q}%`)
      .order("name")
      .limit(5);
    doctors = (data ?? []) as typeof doctors;
  } else {
    doctors = (await listDoctorDirectory(supabase, q)).slice(0, 5).map((doctor) => ({ ...doctor, clinic: null }));
  }

  const conditions = [`patient_name.ilike.%${q}%`];
  const digits = q.replace(/^a-?/i, "");
  if (/^\d+$/.test(digits)) conditions.push(`number.eq.${Number(digits)}`);
  if (doctors.length) conditions.push(`doctor_id.in.(${doctors.map((doctor) => doctor.id).join(",")})`);

  const { data: found } = await supabase
    .from("orders")
    .select("id, number, patient_name, status, cancelled_at, doctor_id, doctor:doctors(name)")
    .or(conditions.join(","))
    .order("number", { ascending: false })
    .limit(6);
  const orders = await fillMissingDoctors(
    supabase,
    (found ?? []) as unknown as {
      id: string;
      number: number;
      patient_name: string;
      status: string;
      cancelled_at: string | null;
      doctor_id: string;
      doctor: { name: string } | { name: string }[] | null;
    }[],
  );

  return {
    doctors,
    orders: orders.map((order) => {
      const doctor = order.doctor;
      return {
        id: order.id,
        code: orderCode(order.number),
        patient: order.patient_name,
        doctor: (Array.isArray(doctor) ? doctor[0]?.name : doctor?.name) ?? "",
        status: order.status,
        cancelled: Boolean(order.cancelled_at),
      };
    }),
  };
}

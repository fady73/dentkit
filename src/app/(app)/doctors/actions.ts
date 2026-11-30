"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/session";
import { fail, text, type ActionState } from "@/lib/action-state";
import { isEgyptianMobile, normalizeDigits } from "@/lib/domain/phone";
import { parsePriceInput } from "@/lib/domain/pricing";

function readDoctor(formData: FormData) {
  return {
    name: text(formData, "name"),
    clinic: text(formData, "clinic"),
    phone: normalizeDigits(text(formData, "phone")),
    delivery_address: text(formData, "delivery_address"),
    note: text(formData, "note"),
  };
}

function validateDoctor(doctor: ReturnType<typeof readDoctor>): string | null {
  if (!doctor.name) return "اكتب اسم الدكتور.";
  if (!isEgyptianMobile(doctor.phone)) return "رقم الموبايل 11 رقم ويبدأ بـ 01، أو يبدأ بـ +20.";
  return null;
}

export async function createDoctor(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role === "technician") return fail("إضافة الدكتور لصاحب المعمل.");
  const supabase = await createClient();
  const doctor = readDoctor(formData);
  const problem = validateDoctor(doctor);
  if (problem) return fail(problem);

  const { data, error } = await supabase
    .from("doctors")
    .insert({
      lab_id: ctx.lab.id,
      name: doctor.name,
      clinic: doctor.clinic || null,
      phone: doctor.phone,
      delivery_address: doctor.delivery_address || null,
      note: doctor.note || null,
    })
    .select("id")
    .single();

  if (error || !data) return fail("ما قدرناش نحفظ الدكتور. جرّب تاني.");

  revalidatePath("/doctors");
  // بعد الحفظ تفتح صفحة الدكتور لتسعير البنود
  redirect(ctx.role === "owner" ? `/doctors/${data.id}?tab=prices` : `/doctors/${data.id}`);
}

export type DoctorQuickState = {
  error?: string;
  doctor?: { id: string; name: string; clinic: string | null };
} | null;

// إضافة دكتور من غير redirect: بتستخدم في modal الأطباء وفورم الطلب
export async function createDoctorQuick(_prev: DoctorQuickState, formData: FormData): Promise<DoctorQuickState> {
  const ctx = await requireSession();
  if (ctx.role === "technician") return { error: "إضافة الدكتور لصاحب المعمل." };
  const supabase = await createClient();
  const doctor = readDoctor(formData);
  const problem = validateDoctor(doctor);
  if (problem) return { error: problem };

  const { data, error } = await supabase
    .from("doctors")
    .insert({
      lab_id: ctx.lab.id,
      name: doctor.name,
      clinic: doctor.clinic || null,
      phone: doctor.phone,
      delivery_address: doctor.delivery_address || null,
      note: doctor.note || null,
    })
    .select("id, name, clinic")
    .single();

  if (error || !data) return { error: "ما قدرناش نحفظ الدكتور. جرّب تاني." };

  revalidatePath("/doctors");
  return { doctor: { id: data.id, name: data.name, clinic: data.clinic ?? null } };
}

export async function updateDoctor(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role === "technician") return fail("تعديل الدكتور لصاحب المعمل.");
  const supabase = await createClient();
  const id = text(formData, "doctor_id");
  const doctor = readDoctor(formData);
  const problem = validateDoctor(doctor);
  if (problem) return fail(problem);

  const { error } = await supabase
    .from("doctors")
    .update({
      name: doctor.name,
      clinic: doctor.clinic || null,
      phone: doctor.phone,
      delivery_address: doctor.delivery_address || null,
      note: doctor.note || null,
    })
    .eq("id", id);
  if (error) return fail("ما قدرناش نحفظ التعديل.");

  revalidatePath("/doctors");
  redirect(`/doctors/${id}`);
}

export async function savePrices(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الأسعار لصاحب المعمل بس.");
  const supabase = await createClient();
  const doctorId = text(formData, "doctor_id");

  const { data: catalog } = await supabase.from("work_types").select("code");
  const upserts: { doctor_id: string; lab_id: string; code: string; price: number }[] = [];
  const clears: string[] = [];

  for (const item of catalog ?? []) {
    const parsed = parsePriceInput(text(formData, `price_${item.code}`));
    if (!parsed.ok) return fail(parsed.error);
    if (parsed.value == null) clears.push(item.code);
    else upserts.push({ doctor_id: doctorId, lab_id: ctx.lab.id, code: item.code, price: parsed.value });
  }

  if (upserts.length) {
    const { error } = await supabase.from("doctor_prices").upsert(upserts, { onConflict: "doctor_id,code" });
    if (error) return fail("ما قدرناش نحفظ الأسعار.");
  }
  if (clears.length) {
    await supabase.from("doctor_prices").delete().eq("doctor_id", doctorId).in("code", clears);
  }

  revalidatePath(`/doctors/${doctorId}`);
  return { ok: "اتحفظت الأسعار. الطلبات المسجلة قبل كده ما اتغيرتش." };
}

export async function regenerateDoctorLink(formData: FormData) {
  const ctx = await requireSession();
  const doctorId = text(formData, "doctor_id");
  if (ctx.role !== "owner") {
    redirect(`/doctors/${doctorId}?error=${encodeURIComponent("إعادة توليد اللينك لصاحب المعمل.")}`);
  }
  const supabase = await createClient();
  const token = randomBytes(32).toString("hex");
  const { error } = await supabase.from("doctors").update({ portal_token: token }).eq("id", doctorId).eq("lab_id", ctx.lab.id);
  if (error) redirect(`/doctors/${doctorId}?error=${encodeURIComponent("ما قدرناش نولّد لينك جديد.")}`);
  revalidatePath(`/doctors/${doctorId}`);
  redirect(`/doctors/${doctorId}`);
}

"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { fail, text } from "@/lib/action-state";
import { isShade } from "@/lib/domain/catalog";
import { isValidIsoDate } from "@/lib/domain/dates";
import { canonicalMobile, isEgyptianMobile } from "@/lib/domain/phone";
import { bridgePontics, normalizeTeeth } from "@/lib/domain/teeth";
import { accessFrom } from "@/lib/plan-access";
import { isLabSuspended } from "@/lib/lab-status";
import { hasFeature } from "@/lib/plans";
import { publicOrigin } from "@/lib/origin";
import { orderCode } from "@/lib/types";
import { fireOrdersUsage } from "@/lib/notify-hooks";
import {
  DriveQuotaError,
  drivePath,
  googleDriveConfigured,
  labAccessToken,
  uploadDriveFile,
} from "@/lib/drive";

export type CaseFormState = {
  error?: string;
  ok?: string;
  fieldErrors?: Record<string, string>;
  code?: string;
  trackUrl?: string;
} | null;

const MAX_FILES = 10;
const MAX_FILE_BYTES = 15 * 1024 * 1024;

function pickFiles(formData: FormData): File[] {
  return formData
    .getAll("files")
    .filter((value): value is File => value instanceof File && value.size > 0)
    .slice(0, MAX_FILES);
}

async function uploadIntakeFiles(input: {
  labId: string;
  orderId: string;
  files: File[];
}): Promise<{ failed: number; notConnected?: boolean; driveFull?: boolean }> {
  const admin = createAdminClient();
  if (!googleDriveConfigured()) {
    let failed = 0;
    for (const [index, file] of input.files.entries()) {
      if (file.size > MAX_FILE_BYTES) {
        failed += 1;
        continue;
      }
      const match = /\.([A-Za-z0-9]{1,8})$/.exec(file.name);
      const extension = match ? `.${match[1].toLowerCase()}` : "";
      const path = `${input.labId}/${input.orderId}/${Date.now()}-${index + 1}${extension}`;
      const uploaded = await admin.storage.from("order-files").upload(path, file, {
        contentType: file.type || "application/octet-stream",
      });
      if (uploaded.error) {
        failed += 1;
        continue;
      }
      const inserted = await admin.from("order_files").insert({
        lab_id: input.labId,
        order_id: input.orderId,
        path,
        name: file.name.slice(0, 200),
        size_bytes: file.size,
      });
      if (inserted.error) failed += 1;
    }
    return { failed };
  }

  const drive = await labAccessToken(input.labId);
  if (!drive) return { failed: input.files.length, notConnected: true };

  let failed = 0;
  for (const file of input.files) {
    if (file.size > MAX_FILE_BYTES) {
      failed += 1;
      continue;
    }
    try {
      const googleId = await uploadDriveFile(drive.token, drive.folderId, file);
      const { error } = await admin.from("order_files").insert({
        lab_id: input.labId,
        order_id: input.orderId,
        path: drivePath(googleId),
        name: file.name.slice(0, 200),
        size_bytes: file.size,
      });
      if (error) failed += 1;
    } catch (error) {
      if (error instanceof DriveQuotaError) return { failed: failed + 1, driveFull: true };
      failed += 1;
    }
  }
  return { failed };
}

export async function submitDoctorCase(_prev: CaseFormState, formData: FormData): Promise<CaseFormState> {
  const token = text(formData, "token");
  if (token.length < 8) return fail("الرابط مش صحيح.");
  if (!hasAdminKey()) return fail("الإرسال مش متاح دلوقتي. كلم المعمل.");

  const doctorName = text(formData, "doctor_name").slice(0, 80);
  const doctorPhone = text(formData, "doctor_phone");
  const patient = text(formData, "patient_name").slice(0, 80);
  const procedureCode = text(formData, "procedure_code");
  const shade = text(formData, "shade") || "غير محدد";
  const dueDate = text(formData, "due_date");
  const notes = text(formData, "notes").slice(0, 1000);
  const teeth = normalizeTeeth(formData.getAll("teeth").map(String));

  const fieldErrors: Record<string, string> = {};
  if (doctorName.length < 2) fieldErrors.doctor_name = "اكتب اسمك.";
  if (!isEgyptianMobile(doctorPhone)) fieldErrors.doctor_phone = "اكتب موبايل مصري صحيح.";
  if (!patient) fieldErrors.patient_name = "اكتب اسم المريض.";
  if (!procedureCode) fieldErrors.procedure_code = "اختار التركيبة.";
  if (teeth.length === 0) fieldErrors.teeth = "اختار سنة من رسمة الأسنان.";
  if (!isValidIsoDate(dueDate)) fieldErrors.due_date = "اختار تاريخ التسليم.";
  if (!isShade(shade)) fieldErrors.shade = "اختار اللون.";
  const files = pickFiles(formData);
  if (formData.getAll("files").filter((value) => value instanceof File && value.size > 0).length > MAX_FILES) {
    fieldErrors.files = "أقصى حاجة 10 ملفات.";
  } else if (files.some((file) => file.size > MAX_FILE_BYTES)) {
    fieldErrors.files = "كل ملف لحد 15 ميجا.";
  }
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  const admin = createAdminClient();
  const slugLookup = await admin
    .from("labs")
    .select("id, name, plan, plan_expires_at")
    .eq("intake_slug", token)
    .maybeSingle();
  let lab = slugLookup.data;
  if (!lab && token.length >= 32) {
    const tokenLookup = await admin
      .from("labs")
      .select("id, name, plan, plan_expires_at")
      .eq("intake_token", token)
      .maybeSingle();
    lab = tokenLookup.data;
  }
  if (!lab) return fail("الرابط مش صحيح.");

  if (await isLabSuspended(admin, lab.id)) return fail("الرابط ده مش متاح دلوقتي. كلم المعمل.");
  const access = accessFrom(lab.plan, lab.plan_expires_at);
  if (!hasFeature(access, "doctor_intake")) return fail("الرابط ده مش متاح دلوقتي. كلم المعمل.");

  const [{ data: doctors }, { data: item }] = await Promise.all([
    admin.from("doctors").select("id, phone").eq("lab_id", lab.id),
    admin
      .from("work_types")
      .select("code, active:is_active")
      .eq("lab_id", lab.id)
      .eq("code", procedureCode)
      .maybeSingle(),
  ]);
  if (!item?.active) return { fieldErrors: { procedure_code: "التركيبة دي مش متاحة." } };

  const phoneKey = canonicalMobile(doctorPhone);
  const matched = (doctors ?? []).filter((doctor) => canonicalMobile(String(doctor.phone ?? "")) === phoneKey);
  if (matched.length > 1) {
    return { fieldErrors: { doctor_phone: "الرقم ده متسجل لأكتر من دكتور. كلم المعمل." } };
  }
  let doctorId = matched[0]?.id ?? "";
  let createdDoctor = false;
  if (!doctorId) {
    const inserted = await admin
      .from("doctors")
      .insert({
        lab_id: lab.id,
        name: doctorName,
        phone: phoneKey,
      })
      .select("id")
      .single();
    if (inserted.error || !inserted.data) return fail("ما قدرناش نسجّلك عند المعمل. جرّب تاني.");
    doctorId = inserted.data.id;
    createdDoctor = true;
  }

  // السعر بيتحسب في قاعدة البيانات (سعر الدكتور أو سعر المعمل × الكمية)
  const id = randomUUID();
  const { data: created, error } = await admin
    .from("orders")
    .insert({
      id,
      lab_id: lab.id,
      doctor_id: doctorId,
      patient_name: patient,
      procedure_code: procedureCode,
      teeth,
      pontics: bridgePontics(teeth),
      shade,
      kind: "normal",
      due_date: dueDate,
      notes: notes || null,
      source: "doctor",
      created_by: null,
    })
    .select("id, number, track_token")
    .single();

  if (error?.message?.includes("subscription_expired")) return fail("المعمل مش بيستقبل طلبات دلوقتي. كلمه.");
  if (error?.message?.includes("plan_limit_reached")) {
    fireOrdersUsage({ labId: lab.id, access, blocked: true });
    return fail("المعمل وصل لحد الطلبات دلوقتي. كلمه عشان يكمّل.");
  }
  if (error || !created) return fail("ما قدرناش نبعت الحالة. جرّب تاني أو كلم المعمل.");

  await admin.from("order_events").insert({
    order_id: id,
    lab_id: lab.id,
    actor_id: null,
    from_status: null,
    to_status: "receive",
    note: createdDoctor ? "الدكتور بعت الحالة من الرابط، واتسجل كدكتور جديد" : "الدكتور بعت الحالة من الرابط",
  });

  let fileNote = "";
  if (files.length) {
    const uploaded = await uploadIntakeFiles({ labId: lab.id, orderId: id, files });
    if (uploaded.driveFull) fileNote = " الحالة اتبعتت، بس الملف ما اترفعش لأن مساحة الدرايف خلصت.";
    else if (uploaded.notConnected) fileNote = " الحالة اتبعتت، بس الملفات ما اترفعتش. ابعتها للمعمل على واتساب.";
    else if (uploaded.failed) fileNote = " الحالة اتبعتت، بس فيه ملف ما اترفعش.";
  }

  revalidatePath("/today");
  revalidatePath("/orders");
  revalidatePath("/doctors");

  const origin = hasFeature(access, "doctor_order_details") ? await publicOrigin() : "";
  const trackUrl = origin && created.track_token ? `${origin}/track/${created.track_token}` : undefined;
  return {
    ok: `الحالة اتبعتت للمعمل برقم ${orderCode(created.number)}.${fileNote}`,
    code: orderCode(created.number),
    trackUrl,
  };
}

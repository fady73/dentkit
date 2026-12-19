"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { fail, text, type ActionState } from "@/lib/action-state";
import { isShade } from "@/lib/domain/catalog";
import { cairoToday, isValidIsoDate } from "@/lib/domain/dates";
import {
  MAX_PENDING_PER_DOCTOR,
  isClaimMethod,
  validateMethodLabel,
  validateTransferredOn,
} from "@/lib/domain/payment-claims";
import { parsePriceInput } from "@/lib/domain/pricing";
import { bridgePontics, normalizeTeeth } from "@/lib/domain/teeth";
import { loadDoctorSummary, resolveDoctorLink } from "@/lib/doctor-link";
import { overpaymentOf } from "@/lib/domain/balance";
import { formatEGP } from "@/lib/domain/billing";
import { hasFeature } from "@/lib/plans";
import { fireNotify, fireOrdersUsage } from "@/lib/notify-hooks";
import { newOrderNotify, paymentTransferNotify } from "@/lib/notify-events";
import { after } from "next/server";

export type DoctorOrderState = { error?: string; fieldErrors?: Record<string, string> } | null;

const MAX_FILES = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const HOUR_LIMIT = 10;

function imageFiles(formData: FormData): File[] {
  return formData
    .getAll("files")
    .filter((value): value is File => value instanceof File && value.size > 0);
}

export async function submitDoctorOrder(_prev: DoctorOrderState, formData: FormData): Promise<DoctorOrderState> {
  const token = text(formData, "token");
  const doctor = await resolveDoctorLink(token);
  if (!doctor) return fail("الرابط مش صالح.");
  if (!hasFeature(doctor.access, "doctor_intake")) return fail("إرسال الطلبات مش متاح في باقة المعمل الحالية.");

  const patient = text(formData, "patient_name");
  const procedureCode = text(formData, "procedure_code");
  const shade = text(formData, "shade") || "غير محدد";
  const dueDate = text(formData, "due_date");
  const notes = text(formData, "notes");
  const teeth = normalizeTeeth(formData.getAll("teeth").map(String));
  const files = imageFiles(formData);
  const fieldErrors: Record<string, string> = {};
  if (patient.length < 2) fieldErrors.patient_name = "اكتب اسم المريض.";
  if (!procedureCode) fieldErrors.procedure_code = "اختار نوع الشغل.";
  if (!teeth.length) fieldErrors.teeth = "اختار سنة من رسمة الأسنان.";
  if (!isValidIsoDate(dueDate)) fieldErrors.due_date = "اختار تاريخ التسليم.";
  if (!isShade(shade)) fieldErrors.shade = "اختار لون من القائمة.";
  if (files.length > MAX_FILES) fieldErrors.files = "أقصى حاجة 5 صور.";
  else if (files.some((file) => file.size > MAX_FILE_BYTES || !file.type.startsWith("image/"))) {
    fieldErrors.files = "كل صورة لازم تكون 5 ميجا أو أقل.";
  }
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  const admin = createAdminClient();
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("doctor_id", doctor.doctorId)
    .eq("source", "doctor")
    .gte("created_at", since);
  if ((count ?? 0) >= HOUR_LIMIT) return fail("وصلت لحد 10 طلبات في الساعة. جرّب بعد شوية.");

  const { data: item } = await admin
    .from("work_types")
    .select("code, name, active:is_active")
    .eq("lab_id", doctor.labId)
    .eq("code", procedureCode)
    .maybeSingle();
  if (!item || item.active === false) return fail("التركيبة دي مش متاحة.");

  const id = randomUUID();
  // السعر بيتحسب في قاعدة البيانات (سعر الدكتور أو سعر المعمل × الكمية)
  const { error } = await admin.from("orders").insert({
    id,
    lab_id: doctor.labId,
    doctor_id: doctor.doctorId,
    patient_name: patient,
    procedure_code: procedureCode,
    teeth,
    pontics: bridgePontics(teeth),
    shade,
    due_date: dueDate,
    notes: notes || null,
    source: "doctor",
    created_by: null,
    confirmed_at: null,
  });
  if (error?.message?.includes("subscription_expired")) return fail("المعمل مش بيستقبل طلبات دلوقتي. كلمه.");
  if (error?.message?.includes("plan_limit_reached")) {
    // المالك يعرف إن الدكتور اتمنع (مرة واحدة في الدورة)
    fireOrdersUsage({ labId: doctor.labId, access: doctor.access, blocked: true });
    return fail("المعمل وصل لحد الطلبات دلوقتي. كلمه.");
  }
  if (error) return fail("ما قدرناش نبعت الطلب. جرّب تاني.");

  await admin.from("order_events").insert({
    order_id: id,
    lab_id: doctor.labId,
    actor_id: null,
    from_status: null,
    to_status: "receive",
    note: "الدكتور بعت الطلب من لينكه، ومستني تأكيد المعمل",
  });

  // الصور والإشعارات بعد الرد (after): الدكتور بيتحوّل لصفحة الطلب على طول من غير ما يستنى الرفع
  after(async () => {
    await Promise.all(
      files.map(async (file, index) => {
        const match = /\.([A-Za-z0-9]{1,8})$/.exec(file.name);
        const extension = match ? `.${match[1].toLowerCase()}` : ".jpg";
        const path = `${doctor.labId}/${id}/${Date.now()}-${index + 1}${extension}`;
        const uploaded = await admin.storage.from("doctor-photos").upload(path, file, {
          contentType: file.type || "image/jpeg",
        });
        if (uploaded.error) {
          // الطلب اتسجّل، فمنكمّل ونسجّل السبب في اللوج عشان نعرف نتابعه
          console.error("[doctor-order] photo upload failed", uploaded.error.message);
          return;
        }
        await admin.from("order_files").insert({
          lab_id: doctor.labId,
          order_id: id,
          path: `dphoto:${path}`,
          name: file.name.slice(0, 200),
          size_bytes: file.size,
        });
      }),
    );
  });

  // إشعارات بعد ما الطلب اتسجّل: المالك والفنيين (من غير سعر)، وتنبيه المالك لو الاستهلاك وصل 80% من الحد
  after(() => {
    fireNotify(
      newOrderNotify({
        labId: doctor.labId,
        orderId: id,
        doctorName: doctor.doctorName,
        patientName: patient,
        caseType: typeof item.name === "string" ? item.name : "",
      }),
    );
    fireOrdersUsage({ labId: doctor.labId, access: doctor.access });
  });

  revalidatePath("/today");
  revalidatePath("/orders");
  redirect(`/d/${token}/orders/${id}`);
}

// ============ إيصال دفع من الدكتور ============
// الدكتور بيحوّل (إنستاباي، فودافون كاش، تحويل بنكي، أو طريقة تانية باسم يكتبه) وبيرفع صورة الإيصال.
// صاحب المعمل بيأكد من صفحة التحويلات. تحصيل الدفع في الباقة المدفوعة بس.
const PROOF_MAX_BYTES = 5 * 1024 * 1024;
const PROOF_EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const CLAIM_HOUR_LIMIT = 5;

export async function submitPaymentClaim(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const token = text(formData, "token");
  const doctor = await resolveDoctorLink(token);
  if (!doctor) return fail("الرابط مش صالح.");
  if (!hasFeature(doctor.access, "payment_collection")) return fail("الدفع من الرابط مش متاح في باقة المعمل الحالية. كلّم المعمل.");

  const amountParsed = parsePriceInput(text(formData, "amount"));
  if (!amountParsed.ok || amountParsed.value == null || amountParsed.value <= 0) {
    return fail("اكتب المبلغ اللي حوّلته.");
  }

  // المستحق بيتحسب هنا على السيرفر. الفورم بيبعت بس موافقة الدكتور (ack_over) على إن الزيادة رصيد ليه.
  const summary = await loadDoctorSummary(doctor.doctorId);
  const over = overpaymentOf(amountParsed.value, summary.balance);
  if (over.exceeds && formData.get("ack_over") !== "1") {
    return fail(
      over.due > 0
        ? `المبلغ أكبر من المستحق بـ ${formatEGP(over.excess)}. الزيادة هتتسجل رصيد ليك عند المعمل وتتخصم من الطلبات الجاية. علّم على «فاهم، كمّل الإرسال» وابعت تاني، أو عدّل المبلغ.`
        : `مفيش مستحقات عليك حاليًا. المبلغ هيتسجل دفعة مقدمة (رصيد ليك عند المعمل). علّم على «فاهم، كمّل الإرسال» وابعت تاني.`,
    );
  }

  const method = text(formData, "method");
  if (!isClaimMethod(method)) return fail("اختار طريقة الدفع.");
  if (!doctor.paymentMethods.some((enabled) => enabled.kind === method)) return fail("المعمل مش مفعّل طريقة الدفع دي.");

  // "أخرى" لازم لها اسم، وتاريخ التحويل اختياري
  const label = validateMethodLabel(method, text(formData, "method_label"));
  if (!label.ok) return fail(label.error);
  const transferred = validateTransferredOn(text(formData, "transferred_on"), cairoToday());
  if (!transferred.ok) return fail(transferred.error);

  const reference = text(formData, "reference").slice(0, 60) || null;
  const proof = formData.get("proof");
  if (!(proof instanceof File) || proof.size === 0) return fail("ارفع صورة الإيصال.");
  const extension = PROOF_EXTENSIONS[proof.type];
  if (!extension) return fail("الصورة لازم تكون JPG أو PNG أو WebP.");
  if (proof.size > PROOF_MAX_BYTES) return fail("الصورة لازم تكون 5 ميجا أو أقل.");

  const admin = createAdminClient();
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from("payment_claims")
    .select("id", { count: "exact", head: true })
    .eq("doctor_id", doctor.doctorId)
    .gte("created_at", since);
  if ((count ?? 0) >= CLAIM_HOUR_LIMIT) return fail("بعتّ إيصالات كتير في الساعة دي. جرّب بعد شوية.");

  // الإيصالات اللي لسه المعمل ما راجعهاش: حد أقصى عشان اللينك العام ما يتغرقش
  const { count: pending } = await admin
    .from("payment_claims")
    .select("id", { count: "exact", head: true })
    .eq("doctor_id", doctor.doctorId)
    .eq("status", "pending");
  if ((pending ?? 0) >= MAX_PENDING_PER_DOCTOR) {
    return fail("عندك إيصالات كتير لسه المعمل ما راجعهاش. استنى لما يتأكدوا.");
  }

  const claimId = randomUUID();
  const path = `${doctor.labId}/${doctor.doctorId}/${claimId}.${extension}`;
  const uploaded = await admin.storage.from("payment-proofs").upload(path, proof, { contentType: proof.type });
  if (uploaded.error) return fail("ما قدرناش نرفع الصورة. جرّب تاني.");

  const { error } = await admin.from("payment_claims").insert({
    id: claimId,
    lab_id: doctor.labId,
    doctor_id: doctor.doctorId,
    amount: amountParsed.value,
    method,
    method_label: label.value,
    reference,
    transferred_on: transferred.value,
    proof_path: path,
  });
  if (error) {
    await admin.storage.from("payment-proofs").remove([path]);
    return fail("ما قدرناش نسجّل الإيصال. جرّب تاني.");
  }

  // المالك بس يتنبّه (والمبلغ مسموح في نسخته)
  fireNotify(
    paymentTransferNotify({
      labId: doctor.labId,
      claimId,
      doctorName: doctor.doctorName,
      amount: amountParsed.value,
    }),
  );

  revalidatePath(`/d/${token}/account`);
  revalidatePath("/payments/transfers");
  return { ok: "اتبعت الإيصال للمعمل. هيتأكد قريب." };
}

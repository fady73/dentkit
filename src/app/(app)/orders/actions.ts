"use server";
import { permErrorMessage } from "@/lib/team-perms";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/session";
import { fail, text, type ActionState } from "@/lib/action-state";
import { isShade } from "@/lib/domain/catalog";
import { cairoToday, formatDateAr, isValidIsoDate } from "@/lib/domain/dates";
import { parsePriceInput } from "@/lib/domain/pricing";
import { bridgePontics, normalizeTeeth } from "@/lib/domain/teeth";
import { checkTransition, dueDateAfterConfirm, isOrderStatus, seesMoney, type OrderStatus } from "@/lib/domain/status";
import { doctorMessageUrl } from "@/lib/doctor-link";
import { getDirectoryDoctor } from "@/lib/doctor-directory";
import { orderReadyMessage, orderReceivedMessage, withLabSignature } from "@/lib/domain/messages";
import { deliverMessage, getWhatsAppSettings, queueMessage } from "@/lib/whatsapp";
import { orderCode } from "@/lib/types";
import { getLabAccess, ordersThisCycle, UPGRADE_HINT } from "@/lib/plan-access";
import { getLimit, planName } from "@/lib/plans";
import { fireNotify, fireOrdersUsage } from "@/lib/notify-hooks";
import { orderAssignedNotify, techStatusNotify } from "@/lib/notify-events";
import { writeAudit } from "@/lib/audit";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import {
  DriveQuotaError,
  deleteDriveFile,
  driveFileId,
  drivePath,
  googleDriveConfigured,
  labAccessToken,
  uploadDriveFile,
} from "@/lib/drive";
import { effectivePrice } from "@/lib/domain/billing";

export type OrderFormState = {
  fieldErrors?: Record<string, string>;
  error?: string;
} | null;

const MAX_FILES = 10;
const MAX_FILE_BYTES = 15 * 1024 * 1024;

type DriveTarget = Awaited<ReturnType<typeof labAccessToken>>;

async function uploadFiles(input: {
  labId: string;
  orderId: string;
  files: File[];
  /** لو اتجاب قبل كده (الفحص السريع قبل الرد) منجيبوش تاني */
  drive?: DriveTarget;
}): Promise<{ failed: number; notConnected?: boolean; driveFull?: boolean }> {
  const supabase = await createClient();
  // لحد ما مفاتيح جوجل تتضاف على السيرفر، الرفع يفضل على Supabase
  if (!googleDriveConfigured()) return uploadToSupabase(supabase, input);

  const drive = input.drive === undefined ? await labAccessToken(input.labId) : input.drive;
  if (!drive) return { failed: input.files.length, notConnected: true };

  let failed = 0;
  for (const file of input.files) {
    if (file.size === 0) continue;
    if (file.size > MAX_FILE_BYTES) {
      failed += 1;
      continue;
    }
    try {
      const googleId = await uploadDriveFile(drive.token, drive.folderId, file);
      const { error } = await supabase.from("order_files").insert({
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

async function uploadToSupabase(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: { labId: string; orderId: string; files: File[] },
): Promise<{ failed: number }> {
  const results = await Promise.all(
    input.files.map(async (file, i): Promise<boolean> => {
      if (file.size === 0) return true;
      if (file.size > MAX_FILE_BYTES) return false;
      const match = /\.([A-Za-z0-9]{1,8})$/.exec(file.name);
      const extension = match ? `.${match[1].toLowerCase()}` : "";
      const path = `${input.labId}/${input.orderId}/${Date.now()}-${i + 1}${extension}`;
      const { error } = await supabase.storage.from("order-files").upload(path, file, {
        contentType: file.type || "application/octet-stream",
      });
      if (error) return false;
      const inserted = await supabase.from("order_files").insert({
        lab_id: input.labId,
        order_id: input.orderId,
        path,
        name: file.name.slice(0, 200),
        size_bytes: file.size,
      });
      return !inserted.error;
    }),
  );
  return { failed: results.filter((ok) => !ok).length };
}

function pickFiles(formData: FormData): File[] {
  return formData
    .getAll("files")
    .filter((value): value is File => value instanceof File && value.size > 0)
    .slice(0, MAX_FILES);
}

export async function createOrder(_prev: OrderFormState, formData: FormData): Promise<OrderFormState> {
  const ctx = await requireSession();
  if (!ctx.perms.createOrders) return { error: "صاحب المعمل مش مدّيك صلاحية تسجيل طلبات جديدة." };
  const supabase = await createClient();

  // حد الطلبات الشهري حسب الباقة
  const access = await getLabAccess(ctx.lab.id);
  const ordersLimit = getLimit(access, "orders_per_month");
  const cycle = ordersLimit !== null ? await ordersThisCycle(supabase) : null;
  if (cycle && ordersLimit !== null && cycle.used >= ordersLimit) {
    fireOrdersUsage({ labId: ctx.lab.id, access, blocked: true });
    return {
      error: `وصلت للحد (${ordersLimit} طلب كل 30 يوم) في باقة ${planName(access.plan)}${
        access.expired ? " بعد انتهاء اشتراكك" : ""
      }. ${UPGRADE_HINT}`,
    };
  }

  const doctorId = text(formData, "doctor_id");
  const patient = text(formData, "patient_name");
  const procedureCode = text(formData, "procedure_code");
  const shadeInput = text(formData, "shade") || "غير محدد";
  const dueDate = text(formData, "due_date");
  const notes = text(formData, "notes");
  const material = text(formData, "material").slice(0, 80) || null;
  const margin = text(formData, "margin").slice(0, 80) || null;
  const finish = text(formData, "finish").slice(0, 80) || null;
  const kindInput = text(formData, "kind");
  const parentId = text(formData, "parent_id") || null;
  const teeth = normalizeTeeth(formData.getAll("teeth").map(String));
  // الإسناد لفني للمالك بس (الـ DB بتتحقق من المعمل والحالة). الفني مبيقدرش يسند.
  const assignedTo = seesMoney(ctx.role) ? text(formData, "assigned_to") || null : null;

  const kind = kindInput === "remake" || kindInput === "repair" ? kindInput : "normal";

  const fieldErrors: Record<string, string> = {};
  if (!doctorId) fieldErrors.doctor_id = "اختار الدكتور.";
  if (!patient) fieldErrors.patient_name = "اكتب اسم المريض.";
  if (!procedureCode) fieldErrors.procedure_code = "اختار التركيبة.";
  if (teeth.length === 0) fieldErrors.teeth = "اختار سنة من رسمة الأسنان.";
  if (!isValidIsoDate(dueDate)) fieldErrors.due_date = "اكتب ميعاد التسليم.";
  if (!isShade(shadeInput)) fieldErrors.shade = "اختار لون من القائمة.";

  // السعر: صاحب المعمل يقدر يعدّله، الفني ما بيشوفوش
  let manualPrice: number | null = null;
  // price_manual بيتبعت بس لما صاحب المعمل يعدّل الخانة بإيده. غير كده السعر بيتحسب في الداتابيز.
  if (seesMoney(ctx.role) && text(formData, "price_manual") === "1") {
    const parsed = parsePriceInput(text(formData, "price"));
    if (!parsed.ok) fieldErrors.price = parsed.error;
    else manualPrice = parsed.value;
  }

  if (Object.keys(fieldErrors).length) return { fieldErrors };

  const [doctor, { data: catalogItem }, { data: doctorPriceRow }] = await Promise.all([
    getDirectoryDoctor(supabase, doctorId),
    supabase
      .from("work_types")
      .select("code, name, active:is_active, work_type_pricing(default_price)")
      .eq("code", procedureCode)
      .maybeSingle(),
    seesMoney(ctx.role)
      ? supabase.from("doctor_prices").select("price").eq("doctor_id", doctorId).eq("code", procedureCode).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!doctor) return { fieldErrors: { doctor_id: "اختار الدكتور." } };
  if (!catalogItem || !catalogItem.active) return { fieldErrors: { procedure_code: "اختار التركيبة." } };

  // نوع الشغل ملوش سعر (صفر) لا للدكتور ده ولا افتراضي: صاحب المعمل لازم يكتب السعر بإيده
  if (seesMoney(ctx.role) && effectivePrice(manualPrice) === null) {
    const pricing = catalogItem.work_type_pricing as { default_price?: unknown } | { default_price?: unknown }[] | null;
    const defaultPrice = Array.isArray(pricing) ? pricing[0]?.default_price : pricing?.default_price;
    const resolved =
      effectivePrice((doctorPriceRow as { price?: unknown } | null)?.price as number | null) ??
      effectivePrice(defaultPrice as number | null);
    if (resolved === null) {
      return { fieldErrors: { price: "مفيش سعر للنوع ده. اكتب السعر، أو حدده في قايمة الأسعار من الإعدادات." } };
    }
  }

  // السعر والكمية بيتحسبوا في قاعدة البيانات (triggers على orders). الفني ما بيشوفش السعر أصلاً.
  const id = randomUUID();
  const { data: created, error } = await supabase
    .from("orders")
    .insert({
      id,
      lab_id: ctx.lab.id,
      doctor_id: doctorId,
      patient_name: patient,
      procedure_code: procedureCode,
      teeth,
      pontics: bridgePontics(teeth),
      shade: shadeInput,
      material,
      margin,
      finish,
      kind,
      parent_id: parentId,
      due_date: dueDate,
      notes: notes || null,
      created_by: ctx.userId,
      // بنبعته بس لو اتحدد، عشان الإنشاء يفضل شغّال لو migration 047 لسه متطبقتش
      ...(assignedTo ? { assigned_to: assignedTo } : {}),
    })
    .select("id, number")
    .single();

  const permError = permErrorMessage(error?.message);
  if (permError) return { error: permError };
  if (error?.message?.includes("subscription_expired")) {
    return { error: "فترة التجربة أو الاشتراك خلصت. اشترك من صفحة الاشتراك عشان تكمّل شغلك." };
  }
  if (error?.message?.includes("plan_limit_reached")) {
    fireOrdersUsage({ labId: ctx.lab.id, access, blocked: true });
    return { error: `وصلت للحد المسموح في باقتك (طلبات الفترة الحالية خلصت). ${UPGRADE_HINT}` };
  }
  if (assignedTo && error) {
    return { error: "ما قدرناش نسند الطلب للفني ده (اتأكد إنه شغّال، وإن تحديث 047 اتطبّق). الطلب ما اتسجلش." };
  }
  if (error || !created) {
    return { error: "ما قدرناش نسجّل الطلب. جرّب تاني." };
  }

  // السعر اليدوي من صاحب المعمل: بيتسجل بس لو اختلف عن الحساب التلقائي
  if (seesMoney(ctx.role) && manualPrice != null) {
    const { data: pricing } = await supabase.from("order_pricing").select("total_price").eq("order_id", id).maybeSingle();
    if (!pricing || Number(pricing.total_price) !== manualPrice) {
      const { error: priceError } = await supabase.rpc("set_order_pricing", { p_order: id, p_total: manualPrice, p_note: null });
      if (priceError) console.error("[createOrder] manual price", priceError.message);
    }
  }

  // الرد بيرجع على طول بعد تسجيل الطلب. الرفع والإشعارات والواتساب بيكمّلوا بعد الرد (after)
  // عشان "تسجيل الطلب" ما يستناش 5 ثواني. الفحوص السريعة (درايف مربوط؟ الملف كبير؟) قبل الرد عشان رسايلها تظهر.
  const files = pickFiles(formData);
  const tooBig = files.filter((file) => file.size > MAX_FILE_BYTES).length;
  const toUpload = files.filter((file) => file.size <= MAX_FILE_BYTES);
  let drive: DriveTarget | undefined;
  let notConnected = false;
  if (toUpload.length && googleDriveConfigured()) {
    drive = await labAccessToken(ctx.lab.id);
    notConnected = !drive;
  }

  await supabase.from("order_events").insert({
    order_id: id,
    lab_id: ctx.lab.id,
    actor_id: ctx.userId,
    from_status: null,
    to_status: "receive",
    note: kind === "remake" ? "إعادة تصنيع" : kind === "repair" ? "إصلاح" : null,
  });

  if (toUpload.length && !notConnected) {
    after(async () => {
      const result = await uploadFiles({ labId: ctx.lab.id, orderId: id, files: toUpload, drive });
      if (result.failed || result.driveFull) {
        console.error("[createOrder] background upload", { orderId: id, ...result });
      }
      revalidatePath(`/orders/${id}`);
    });
  }

  // وصل 80% أو الحد؟ المالك يتنبّه مرة واحدة في الدورة
  if (ordersLimit !== null) after(() => fireOrdersUsage({ labId: ctx.lab.id, access }));

  if (assignedTo) {
    const assigned = orderAssignedNotify({
      labId: ctx.lab.id,
      orderId: id,
      assigneeId: assignedTo,
      assignerId: ctx.userId,
      patientName: patient,
      doctorName: doctor.name,
      at: new Date(),
    });
    if (assigned) after(() => fireNotify(assigned));
  }

  if (formData.get("whatsapp") === "on") {
    after(async () => {
    const settings = await getWhatsAppSettings(supabase);
    if (settings.on_order_created) {
      const messageId = await queueMessage(supabase, {
        labId: ctx.lab.id,
        doctorId,
        orderId: id,
        kind: "order_received",
        body: withLabSignature(
          orderReceivedMessage({
            number: orderCode(created.number),
            procedure: catalogItem.name,
            dueDate,
            url: await doctorMessageUrl(ctx.lab.id, doctorId, `/orders/${id}`),
          }),
          ctx.lab.name,
        ),
        template: "order_received",
        params: [orderCode(created.number), catalogItem.name, formatDateAr(dueDate), ctx.lab.name],
      });
      if (messageId) await deliverMessage(messageId);
    }
    });
  }

  revalidatePath("/today");
  revalidatePath("/orders");
  const uploadQuery = notConnected
    ? "&drive=0"
    : tooBig
      ? `&uploadFailed=${tooBig}`
      : toUpload.length
        ? `&uploading=${toUpload.length}`
        : "";
  redirect(`/orders/${id}?created=1${uploadQuery}`);
}

export async function changeStatus(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  const supabase = await createClient();

  const orderId = text(formData, "order_id");
  const to = text(formData, "to");
  const note = text(formData, "note");

  if (!isOrderStatus(to)) return fail("اختار الحالة.");
  if (!ctx.perms.changeStatus) return fail("صاحب المعمل مش مدّيك صلاحية تغيير حالة الطلب.");

  const { data: order } = await supabase
    .from("orders")
    .select("id, number, status, cancelled_at, doctor_id, due_date, procedure_code, track_token, patient_name")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return fail("الطلب مش موجود.");

  const from = order.status as OrderStatus;
  const check = checkTransition({ from, to, cancelled: Boolean(order.cancelled_at), role: ctx.role });
  if (!check.ok) return fail(check.reason);

  const extra = await supabase.from("orders").select("source, confirmed_at, received_on").eq("id", orderId).maybeSingle();
  const patch: { status: string; confirmed_at?: string; due_date?: string } = { status: to };
  if (!extra.error && extra.data?.source === "doctor" && !extra.data.confirmed_at) {
    const today = cairoToday();
    patch.confirmed_at = new Date().toISOString();
    patch.due_date = dueDateAfterConfirm({
      receivedOn: extra.data.received_on,
      dueDate: order.due_date,
      confirmedOn: today,
    });
  }
  const { error } = await supabase.from("orders").update(patch).eq("id", orderId);
  if (error) return fail(permErrorMessage(error.message) ?? (error.message || "ما قدرناش نغيّر الحالة."));

  await supabase.from("order_events").insert({
    order_id: orderId,
    lab_id: ctx.lab.id,
    actor_id: ctx.userId,
    from_status: from,
    to_status: to,
    note: note || null,
  });

  // إشعار الدكتور على الموبايل بيتبعت من Supabase (trigger على orders + Edge Function order-push)

  // المالك يتنبّه لو اللي غيّر الحالة فني (لو المالك هو اللي غيّر مفيش إشعار)
  const techNotice = techStatusNotify({
    labId: ctx.lab.id,
    orderId,
    orderNumber: order.number,
    techName: ctx.fullName,
    patientName: order.patient_name,
    status: to,
    actorRole: ctx.role,
    actorUserId: ctx.userId,
    at: new Date(),
  });
  if (techNotice) fireNotify(techNotice);

  if (to === "ready") {
    const settings = await getWhatsAppSettings(supabase);
    if (settings.on_ready) {
      const messageId = await queueMessage(supabase, {
        labId: ctx.lab.id,
        doctorId: order.doctor_id,
        orderId,
        kind: "order_ready",
        body: withLabSignature(
          orderReadyMessage({
            number: orderCode(order.number),
            patient: order.patient_name,
            url: await doctorMessageUrl(ctx.lab.id, order.doctor_id, `/orders/${orderId}`),
          }),
          ctx.lab.name,
        ),
        template: "order_ready",
        params: [orderCode(order.number), ctx.lab.name],
      });
      if (messageId) await deliverMessage(messageId);
    }
  }

  revalidatePath("/today");
  revalidatePath("/orders");
  revalidatePath("/delivery");
  redirect(`/orders/${orderId}`);
}

export async function cancelOrder(formData: FormData) {
  const ctx = await requireSession();
  const supabase = await createClient();
  const orderId = text(formData, "order_id");

  const { error } = await supabase
    .from("orders")
    .update({ cancelled_at: new Date().toISOString() })
    .eq("id", orderId)
    .is("cancelled_at", null);

  if (error) {
    redirect(`/orders/${orderId}?error=${encodeURIComponent(error.message)}`);
  }

  await supabase.from("order_events").insert({
    order_id: orderId,
    lab_id: ctx.lab.id,
    actor_id: ctx.userId,
    from_status: null,
    to_status: null,
    note: "إلغاء الطلب",
  });

  revalidatePath("/today");
  revalidatePath("/orders");
  redirect(`/orders/${orderId}`);
}

export async function confirmDoctorOrder(formData: FormData) {
  const ctx = await requireSession();
  const orderId = text(formData, "order_id");
  if (!seesMoney(ctx.role)) {
    redirect(`/orders/${orderId}?error=${encodeURIComponent("تأكيد الطلب لصاحب المعمل.")}`);
  }
  const supabase = await createClient();
  const { data: order, error: loadError } = await supabase
    .from("orders")
    .select("id, received_on, due_date, source, confirmed_at, cancelled_at")
    .eq("id", orderId)
    .maybeSingle();
  if (loadError || !order || order.cancelled_at || order.confirmed_at || order.source !== "doctor") {
    redirect(`/orders/${orderId}?error=${encodeURIComponent("الطلب ده مش مستني تأكيد. لو الزرار مش ظاهر، شغّل 027.")}`);
  }
  const today = cairoToday();
  const { error } = await supabase
    .from("orders")
    .update({
      confirmed_at: new Date().toISOString(),
      due_date: dueDateAfterConfirm({ receivedOn: order.received_on, dueDate: order.due_date, confirmedOn: today }),
    })
    .eq("id", orderId)
    .is("confirmed_at", null);
  if (error) redirect(`/orders/${orderId}?error=${encodeURIComponent("ما قدرناش نأكد الطلب. شغّل 027.")}`);
  await supabase.from("order_events").insert({
    order_id: orderId,
    lab_id: ctx.lab.id,
    actor_id: ctx.userId,
    from_status: null,
    to_status: "receive",
    note: "المعمل أكّد طلب الدكتور",
  });
  revalidatePath("/today");
  revalidatePath("/orders");
  redirect(`/orders/${orderId}`);
}

export async function rejectDoctorOrder(formData: FormData) {
  const ctx = await requireSession();
  const orderId = text(formData, "order_id");
  const reason = text(formData, "reason");
  if (!seesMoney(ctx.role)) {
    redirect(`/orders/${orderId}?error=${encodeURIComponent("رفض الطلب لصاحب المعمل.")}`);
  }
  if (reason.length < 2) {
    redirect(`/orders/${orderId}?error=${encodeURIComponent("اكتب سبب الرفض، الدكتور هيشوفه.")}`);
  }
  const supabase = await createClient();
  const { error } = await supabase
    .from("orders")
    .update({ cancelled_at: new Date().toISOString(), cancel_reason: reason })
    .eq("id", orderId)
    .is("confirmed_at", null)
    .is("cancelled_at", null);
  if (error) redirect(`/orders/${orderId}?error=${encodeURIComponent("ما قدرناش نرفض الطلب. شغّل 027.")}`);
  await supabase.from("order_events").insert({
    order_id: orderId,
    lab_id: ctx.lab.id,
    actor_id: ctx.userId,
    from_status: null,
    to_status: null,
    note: `رفض طلب الدكتور: ${reason}`,
  });
  revalidatePath("/today");
  revalidatePath("/orders");
  redirect(`/orders/${orderId}`);
}

// إسناد طلب لفني (أو فك الإسناد لو assigned_to فاضي). للمالك بس، والـ DB trigger بتتحقق من المعمل والحالة.
export async function assignOrder(formData: FormData) {
  const ctx = await requireSession();
  const orderId = text(formData, "order_id");
  const target = text(formData, "assigned_to") || null;
  const back = (message: string): never => redirect(`/orders/${orderId}?error=${encodeURIComponent(message)}`);
  if (!seesMoney(ctx.role)) back("إسناد الطلب لصاحب المعمل بس.");

  const supabase = await createClient();
  const { data: order, error: loadError } = await supabase
    .from("orders")
    .select("id, number, patient_name, doctor_id, status, cancelled_at, assigned_to")
    .eq("id", orderId)
    .maybeSingle();
  if (loadError) back("الإسناد مش متاح لسه. شغّل تحديث قاعدة البيانات 047.");
  if (!order) back("الطلب مش موجود.");
  const current = order as {
    id: string;
    number: number;
    patient_name: string | null;
    doctor_id: string;
    status: string;
    cancelled_at: string | null;
    assigned_to: string | null;
  };
  if (current.cancelled_at || current.status === "delivered") back("مينفعش تسند طلب ملغي أو اتسلّم.");
  if ((current.assigned_to ?? null) === target) redirect(`/orders/${orderId}`);

  const { error } = await supabase.from("orders").update({ assigned_to: target }).eq("id", orderId);
  if (error) back(error.message.includes("مش متاح") ? "الفني ده مش متاح للإسناد (لازم يكون شغّال في معملك)." : "ما قدرناش نسند الطلب. جرّب تاني.");

  let assigneeName = "";
  if (target) {
    const { data: person } = await supabase.from("profiles").select("full_name").eq("id", target).maybeSingle();
    assigneeName = (person as { full_name?: string } | null)?.full_name ?? "";
  }

  await supabase.from("order_events").insert({
    order_id: orderId,
    lab_id: ctx.lab.id,
    actor_id: ctx.userId,
    from_status: null,
    to_status: null,
    note: target ? `اتسند للفني ${assigneeName || "—"}` : "اتفك إسناد الطلب",
  });

  // السجل مش بيمنع الإسناد لو فشل (العملية مش حساسة)، بس بنسجّل الخطأ
  if (hasAdminKey()) {
    try {
      await writeAudit(createAdminClient(), { userId: ctx.userId, email: ctx.email }, "order_assign", ctx.lab.id, {
        order_id: orderId,
        from: current.assigned_to ?? null,
        to: target,
      });
    } catch (auditError) {
      console.error("[assignOrder] audit", auditError instanceof Error ? auditError.message : auditError);
    }
  }

  if (target) {
    const doctor = await getDirectoryDoctor(supabase, current.doctor_id);
    const notice = orderAssignedNotify({
      labId: ctx.lab.id,
      orderId,
      assigneeId: target,
      assignerId: ctx.userId,
      patientName: current.patient_name,
      doctorName: doctor?.name ?? null,
      at: new Date(),
    });
    if (notice) fireNotify(notice);
  }

  revalidatePath("/today");
  revalidatePath("/orders");
  redirect(`/orders/${orderId}`);
}

export async function deleteOrder(formData: FormData) {
  const ctx = await requireSession();
  const orderId = text(formData, "order_id");
  if (!seesMoney(ctx.role)) {
    redirect(`/orders/${orderId}?error=${encodeURIComponent("الحذف للمالك بس.")}`);
  }
  const supabase = await createClient();
  const { data: order } = await supabase
    .from("orders")
    .select("id, status, cancelled_at")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || order.status !== "receive" || order.cancelled_at) {
    redirect(`/orders/${orderId}?error=${encodeURIComponent("الحذف متاح بس للطلب اللي لسه مستلم وما اتعملش عليه حاجة.")}`);
  }

  const [files, payments, children] = await Promise.all([
    supabase.from("order_files").select("id", { count: "exact", head: true }).eq("order_id", orderId),
    supabase.from("payments").select("id", { count: "exact", head: true }).eq("order_id", orderId),
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("parent_id", orderId),
  ]);
  if ((files.count ?? 0) > 0 || (payments.count ?? 0) > 0 || (children.count ?? 0) > 0 || files.error || payments.error) {
    redirect(`/orders/${orderId}?error=${encodeURIComponent("الطلب عليه ملفات أو دفعات، فالإلغاء أأمن من الحذف.")}`);
  }

  const { error } = await supabase.from("orders").delete().eq("id", orderId);
  if (error) {
    redirect(`/orders/${orderId}?error=${encodeURIComponent("ما قدرناش نحذف الطلب. شغّل تحديث قاعدة البيانات 026.")}`);
  }

  revalidatePath("/today");
  revalidatePath("/orders");
  redirect("/orders");
}

export async function updateTeeth(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  const supabase = await createClient();
  const orderId = text(formData, "order_id");
  const teeth = normalizeTeeth(formData.getAll("teeth").map(String));
  if (teeth.length === 0) return fail("اختار سنة من رسمة الأسنان.");

  const { error } = await supabase
    .from("orders")
    .update({ teeth, pontics: bridgePontics(teeth) })
    .eq("id", orderId);
  if (error) return fail("ما قدرناش نحفظ الأسنان.");

  await supabase.from("order_events").insert({
    order_id: orderId,
    lab_id: ctx.lab.id,
    actor_id: ctx.userId,
    note: "تعديل الأسنان",
  });

  revalidatePath(`/orders/${orderId}`);
  redirect(`/orders/${orderId}`);
}

export async function updatePrice(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (!seesMoney(ctx.role)) return fail("الأسعار لصاحب المعمل بس.");
  const supabase = await createClient();
  const orderId = text(formData, "order_id");

  const parsed = parsePriceInput(text(formData, "price"));
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.value == null) return fail("اكتب السعر.");

  const { error } = await supabase.rpc("set_order_pricing", { p_order: orderId, p_total: parsed.value, p_note: null });
  if (error) return fail("ما قدرناش نحفظ السعر.");

  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  return { ok: "اتحفظ السعر. الطلب بقى معدّل يدويًا." };
}

// رجوع للحساب التلقائي (الكمية × سعر الوحدة)
export async function resetOrderPrice(formData: FormData) {
  const ctx = await requireSession();
  const orderId = text(formData, "order_id");
  if (!seesMoney(ctx.role)) redirect(`/orders/${orderId}?error=${encodeURIComponent("الأسعار لصاحب المعمل بس.")}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("reset_order_pricing", { p_order: orderId });
  if (error) redirect(`/orders/${orderId}?error=${encodeURIComponent("ما قدرناش نرجّع السعر للحساب التلقائي.")}`);
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  redirect(`/orders/${orderId}`);
}

// تكلفة الخامات على الطلب (عشان نعرف ربح كل تركيبة). لصاحب المعمل بس.
export async function updateCost(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (!seesMoney(ctx.role)) return fail("التكلفة لصاحب المعمل بس.");
  const supabase = await createClient();
  const orderId = text(formData, "order_id");

  const parsed = parsePriceInput(text(formData, "cost") || "0");
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.value == null) return fail("اكتب التكلفة.");

  const { error } = await supabase.from("order_pricing").update({ cost: parsed.value }).eq("order_id", orderId);
  if (error) return fail("ما قدرناش نحفظ التكلفة. اتأكد إن migration 016 اتنفذت.");

  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/reports");
  return { ok: "اتحفظت التكلفة." };
}

export async function addFiles(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  const orderId = text(formData, "order_id");
  const files = pickFiles(formData);
  if (!files.length) return fail("اختار ملف.");

  const { failed, notConnected, driveFull } = await uploadFiles({ labId: ctx.lab.id, orderId, files });
  revalidatePath(`/orders/${orderId}`);
  if (driveFull) return fail("جوجل درايف بتاعك امتلى. فضي مساحة أو زود مساحة الحساب، وبعدين ارفع الملف تاني.");
  if (notConnected) return fail("اربط جوجل درايف من الإعدادات. الملفات بتترفع على درايف المعمل.");
  if (failed) return fail(`${failed} ملف ما اترفعش (الحد 15 ميجا للملف).`);
  return { ok: "اترفع المرفق على جوجل درايف." };
}

export async function deleteFile(formData: FormData) {
  const ctx = await requireSession();
  const supabase = await createClient();
  const fileId = text(formData, "file_id");
  const orderId = text(formData, "order_id");

  const { data: file } = await supabase.from("order_files").select("path").eq("id", fileId).maybeSingle();
  if (file) {
    const googleId = driveFileId(file.path);
    if (googleId) await deleteDriveFile(ctx.lab.id, googleId);
    else await supabase.storage.from("order-files").remove([file.path]);
    await supabase.from("order_files").delete().eq("id", fileId);
  }
  revalidatePath(`/orders/${orderId}`);
}

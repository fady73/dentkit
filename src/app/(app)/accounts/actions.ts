"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/session";
import { fail, text, type ActionState } from "@/lib/action-state";
import { isPaymentMethod } from "@/lib/domain/catalog";
import { formatEGP } from "@/lib/domain/billing";
import { loadDoctorBalances } from "@/lib/balances";
import { overpaymentOf, validateRefund } from "@/lib/domain/balance";
import { cairoToday, isValidIsoDate, isValidMonthKey } from "@/lib/domain/dates";
import { hasAdminKey, createAdminClient } from "@/lib/supabase/admin";
import { writeAudit } from "@/lib/audit";
import { validatePaidOn, validateRejectReason } from "@/lib/domain/payment-claims";
import { parsePriceInput } from "@/lib/domain/pricing";
import { loadOrderAllocations } from "@/lib/order-payments";
import { featureBlockedMessage } from "@/lib/plan-access";
import { fireDoctorClaimPush } from "@/lib/notify-hooks";

export async function recordPayment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الحسابات لصاحب المعمل بس.");
  const supabase = await createClient();

  const doctorId = text(formData, "doctor_id");
  const month = text(formData, "month");
  const method = text(formData, "method");
  const paidOn = text(formData, "paid_on");
  const note = text(formData, "note");
  const confirmOver = formData.get("confirm_over") === "on";

  const amountParsed = parsePriceInput(text(formData, "amount"));
  if (!amountParsed.ok || amountParsed.value == null || amountParsed.value <= 0) {
    return fail("اكتب مبلغ أكبر من صفر.");
  }
  if (!isPaymentMethod(method)) return fail("اختار طريقة الدفع.");
  if (!isValidIsoDate(paidOn)) return fail("اكتب تاريخ صحيح.");
  if (!isValidMonthKey(month)) return fail("الشهر مش صحيح.");

  const orderId = text(formData, "order_id");

  if (orderId) {
    // دفعة مربوطة بطلب: المبلغ بيتقارن بالمتبقي على الطلب ده
    const { data: order } = await supabase
      .from("orders")
      .select("id, doctor_id, cancelled_at")
      .eq("id", orderId)
      .maybeSingle();
    if (!order || order.doctor_id !== doctorId) return fail("الطلب ده مش بتاع الدكتور.");
    if (order.cancelled_at) return fail("الطلب ملغي، مفيش دفع عليه.");
    const allocations = await loadOrderAllocations(supabase, [doctorId]);
    const orderRemaining = allocations[orderId]?.remaining ?? 0;
    if (amountParsed.value > orderRemaining + 0.001 && !confirmOver) {
      return fail(
        `المبلغ أكبر من المتبقي على الطلب (${formatEGP(orderRemaining)}). علّم على «متابعة رغم إن المبلغ أكبر من الباقي» لو عايز تكمل.`,
      );
    }
  } else {
    // المقارنة بالمستحق الكلي على الدكتور (كل الشهور) محسوب من الداتابيز، مش بباقي الشهر بس
    const balances = await loadDoctorBalances(supabase, { doctorIds: [doctorId] });
    const over = overpaymentOf(amountParsed.value, balances.get(doctorId)?.balance ?? 0);
    if (over.exceeds && !confirmOver) {
      return fail(
        over.due > 0
          ? `المبلغ أكبر من المستحق على الدكتور (${formatEGP(over.due)}) بـ ${formatEGP(over.excess)}. الزيادة هتتسجل رصيد له وتتخصم من فواتيره الجاية. علّم على «متابعة رغم إن المبلغ أكبر من الباقي» لو عايز تكمل.`
          : `الدكتور مالوش مستحقات حاليًا، والمبلغ هيتسجل دفعة مقدمة (رصيد له). علّم على «متابعة رغم إن المبلغ أكبر من الباقي» لو عايز تكمل.`,
      );
    }
  }

  const { error } = await supabase.from("payments").insert({
    lab_id: ctx.lab.id,
    doctor_id: doctorId,
    ...(orderId ? { order_id: orderId } : {}),
    amount: amountParsed.value,
    method,
    paid_on: paidOn,
    note: note || null,
    created_by: ctx.userId,
  });
  if (error) return fail("ما قدرناش نسجّل الدفعة.");

  revalidatePath("/accounts");
  revalidatePath("/orders");
  revalidatePath(`/doctors/${doctorId}`);
  if (text(formData, "back") === "list") redirect(`/accounts?m=${month}`);
  redirect(`/accounts/${doctorId}?m=${month}`);
}

// تأكيد إيصال الدكتور: بيتحول لدفعة (مرة واحدة بس، الـ RPC بيقفل الصف)
export async function confirmPaymentClaim(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الإيصالات لصاحب المعمل بس.");
  const supabase = await createClient();
  const claimId = text(formData, "claim_id");
  const doctorId = text(formData, "doctor_id");
  const amountParsed = parsePriceInput(text(formData, "amount"));
  if (!claimId) return fail("الإيصال مش موجود.");
  if (!amountParsed.ok || amountParsed.value == null || amountParsed.value <= 0) {
    return fail("اكتب مبلغ أكبر من صفر.");
  }

  // تاريخ الدفعة اختياري: لو فاضي الداتابيز بتاخد تاريخ التحويل لو موجود، وإلا النهارده
  const paidOnRaw = text(formData, "paid_on");
  let paidOn: string | null = null;
  if (paidOnRaw) {
    const checked = validatePaidOn(paidOnRaw, cairoToday());
    if (!checked.ok) return fail(checked.error);
    paidOn = checked.value;
  }

  // الزيادة عن المستحق بتتحسب هنا على السيرفر من الداتابيز، ومش من رقم جاي من الفورم
  const { data: claimRow } = await supabase.from("payment_claims").select("doctor_id").eq("id", claimId).maybeSingle();
  if (!claimRow) return fail("الإيصال مش موجود.");
  const balances = await loadDoctorBalances(supabase, { doctorIds: [claimRow.doctor_id as string] });
  const over = overpaymentOf(amountParsed.value, balances.get(claimRow.doctor_id as string)?.balance ?? 0);
  if (over.exceeds && formData.get("ack_over") !== "1") {
    return fail(
      `المبلغ أكبر من المستحق (${formatEGP(over.due)}) بـ ${formatEGP(over.excess)}. الزيادة هتتسجل رصيد للدكتور. علّم على الموافقة أو عدّل المبلغ.`,
    );
  }

  const { error } = await supabase.rpc("confirm_payment_claim", {
    p_claim: claimId,
    p_amount: amountParsed.value,
    p_paid_on: paidOn,
  });
  if (error) {
    return fail(error.message.includes("اتراجع") ? "الإيصال ده اتراجع قبل كده." : "ما قدرناش نأكد الإيصال.");
  }

  // الدكتور يعرف إن تحويله اتأكد (push على موبايله لو مفعّل)
  fireDoctorClaimPush({ labId: ctx.lab.id, claimId, result: "confirmed" });

  revalidatePath("/accounts");
  revalidatePath("/orders");
  revalidatePath("/payments/transfers");
  if (doctorId) {
    revalidatePath(`/doctors/${doctorId}`);
    revalidatePath(`/accounts/${doctorId}`);
  }
  return {
    ok: over.exceeds
      ? `اتأكد الإيصال واتسجلت الدفعة. الزيادة ${formatEGP(over.excess)} اتسجلت رصيد للدكتور.`
      : "اتأكد الإيصال واتسجلت الدفعة.",
  };
}

export async function rejectPaymentClaim(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الإيصالات لصاحب المعمل بس.");
  const supabase = await createClient();
  const claimId = text(formData, "claim_id");
  const doctorId = text(formData, "doctor_id");
  if (!claimId) return fail("الإيصال مش موجود.");
  // السبب إجباري وبيظهر للدكتور في رابطه
  const reason = validateRejectReason(text(formData, "reason"));
  if (!reason.ok) return fail(reason.error);

  const { error } = await supabase.rpc("reject_payment_claim", { p_claim: claimId, p_reason: reason.value });
  if (error) return fail("ما قدرناش نرفض الإيصال. ممكن يكون اتراجع قبل كده.");

  // الدكتور يعرف إن الإيصال اترفض ومعاه السبب (الدكتور بيتحدد من الإيصال نفسه مش من الفورم)
  fireDoctorClaimPush({ labId: ctx.lab.id, claimId, result: "rejected", reason: reason.value });

  revalidatePath("/payments/transfers");
  if (doctorId) revalidatePath(`/accounts/${doctorId}`);
  return { ok: "اترفض الإيصال. الدكتور هيشوف السبب في رابطه." };
}

// بنسجّل إن تذكير اتفتح على واتساب (الفتح نفسه بيحصل من المتصفح بـ wa.me)
export async function logPaymentReminder(formData: FormData) {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return;
  if (await featureBlockedMessage(ctx.lab.id, "payment_reminders")) return;
  const supabase = await createClient();
  const doctorId = text(formData, "doctor_id");
  const body = text(formData, "body").slice(0, 1000) || "تذكير بالمستحق";

  const { data: doctor } = await supabase.from("doctors").select("id").eq("id", doctorId).maybeSingle();
  if (!doctor) return;

  await supabase.from("whatsapp_messages").insert({
    lab_id: ctx.lab.id,
    doctor_id: doctorId,
    order_id: null,
    kind: "payment_reminder",
    channel: "manual",
    body,
    status: "sent",
  });
  revalidatePath(`/accounts/${doctorId}`);
}

// رد مبلغ للدكتور من رصيده الدائن (كاش أو تحويل). الـ RPC بيحسب الرصيد جوه الداتابيز بعد قفل الدكتور،
// فالمبلغ مايعدّيش الرصيد حتى لو اتبعت رقم غلط من الفورم.
export async function refundDoctorCredit(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("رد المبالغ لصاحب المعمل بس.");
  const supabase = await createClient();

  const doctorId = text(formData, "doctor_id");
  const method = text(formData, "method");
  const paidOnRaw = text(formData, "paid_on");
  const note = text(formData, "note").slice(0, 200);
  const amountParsed = parsePriceInput(text(formData, "amount"));
  if (!doctorId) return fail("الدكتور مش موجود.");
  if (!amountParsed.ok || amountParsed.value == null || amountParsed.value <= 0) {
    return fail("اكتب مبلغ أكبر من صفر.");
  }
  if (!isPaymentMethod(method)) return fail("اختار طريقة الرد.");
  let paidOn: string | null = null;
  if (paidOnRaw) {
    const checked = validatePaidOn(paidOnRaw, cairoToday());
    if (!checked.ok) return fail(checked.error);
    paidOn = checked.value;
  }

  const balances = await loadDoctorBalances(supabase, { doctorIds: [doctorId] });
  const check = validateRefund(amountParsed.value, balances.get(doctorId)?.balance ?? 0);
  if (!check.ok) {
    if (check.reason === "no_credit") return fail("الدكتور ده مالوش رصيد عندك، مفيش مبلغ يتردّ.");
    if (check.reason === "exceeds_credit") {
      return fail(`المبلغ أكبر من رصيد الدكتور عندك (${formatEGP(check.credit)}).`);
    }
    return fail("اكتب مبلغ أكبر من صفر.");
  }

  // السجل الأول: لو فشل مفيش رد يتسجّل من غير أثر
  if (!hasAdminKey()) return fail("ما قدرناش نسجّل العملية دلوقتي. جرّب بعد شوية.");
  try {
    await writeAudit(createAdminClient(), { userId: ctx.userId, email: ctx.email }, "payment_refund", ctx.lab.id, {
      doctor_id: doctorId,
      amount: amountParsed.value,
      method,
    });
  } catch {
    return fail("ما قدرناش نسجّل العملية، فالرد ما اتسجلش. جرّب تاني.");
  }

  const { error } = await supabase.rpc("refund_doctor_credit", {
    p_doctor: doctorId,
    p_amount: amountParsed.value,
    p_method: method,
    p_paid_on: paidOn,
    p_note: note || null,
  });
  if (error) {
    if (error.message.includes("no_credit")) return fail("الدكتور ده مالوش رصيد عندك، مفيش مبلغ يتردّ.");
    if (error.message.includes("refund_exceeds_credit")) return fail("المبلغ أكبر من رصيد الدكتور عندك.");
    if (error.message.includes("bad_date")) return fail("التاريخ مش صحيح.");
    return fail("ما قدرناش نسجّل رد المبلغ.");
  }

  revalidatePath("/accounts");
  revalidatePath("/receivables");
  revalidatePath("/doctors");
  revalidatePath(`/doctors/${doctorId}`);
  revalidatePath(`/accounts/${doctorId}`);
  return { ok: `اتسجّل رد ${formatEGP(amountParsed.value)} للدكتور.` };
}

export async function deletePayment(formData: FormData) {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return;
  const supabase = await createClient();
  const id = text(formData, "payment_id");
  const doctorId = text(formData, "doctor_id");
  const month = text(formData, "month");

  await supabase.from("payments").delete().eq("id", id);
  revalidatePath("/accounts");
  revalidatePath("/orders");
  revalidatePath(`/doctors/${doctorId}`);
  redirect(`/accounts/${doctorId}?m=${month}`);
}

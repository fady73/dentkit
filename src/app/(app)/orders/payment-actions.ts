"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/session";
import { fail, text, type ActionState } from "@/lib/action-state";
import { isPaymentMethod } from "@/lib/domain/catalog";
import { formatEGP } from "@/lib/domain/billing";
import { parsePriceInput, totalOf } from "@/lib/domain/pricing";
import { loadOrderAllocations } from "@/lib/order-payments";

// دفعة على طلب معين. المبلغ لازم ما يتعداش المتبقي على الطلب بعد توزيع دفعات الدكتور.
export async function recordOrderPayment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الدفع لصاحب المعمل بس.");
  const supabase = await createClient();

  const orderId = text(formData, "order_id");
  const method = text(formData, "method");
  const note = text(formData, "note");

  const amountParsed = parsePriceInput(text(formData, "amount"));
  if (!orderId) return fail("الطلب مش موجود.");
  if (!amountParsed.ok || amountParsed.value == null || amountParsed.value <= 0) {
    return fail("اكتب مبلغ أكبر من صفر.");
  }
  if (!isPaymentMethod(method)) return fail("اختار طريقة الدفع.");

  const { data: order } = await supabase
    .from("orders")
    .select("id, doctor_id, cancelled_at, order_pricing(total_price)")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return fail("الطلب مش موجود.");
  if (order.cancelled_at) return fail("الطلب ملغي، مفيش دفع عليه.");

  // المتبقي بعد توزيع كل دفعات الدكتور (نفس اللي ظاهر في الطلبات والحسابات)
  const allocations = await loadOrderAllocations(supabase, [order.doctor_id]);
  const remaining = allocations[orderId]?.remaining ?? Math.max(totalOf(order.order_pricing), 0);
  if (remaining <= 0) return fail("الطلب اتدفع كله.");
  if (amountParsed.value > remaining + 0.001) {
    return fail(`المبلغ أكبر من المتبقي على الطلب (${formatEGP(remaining)}).`);
  }

  const { error } = await supabase.from("payments").insert({
    lab_id: ctx.lab.id,
    doctor_id: order.doctor_id,
    order_id: orderId,
    amount: amountParsed.value,
    method,
    note: note || null,
    created_by: ctx.userId,
  });
  if (error) return fail("ما قدرناش نسجّل الدفعة.");

  revalidatePath(`/doctors/${order.doctor_id}`);
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  revalidatePath("/accounts");
  revalidatePath(`/accounts/${order.doctor_id}`);
  return { ok: "اتسجلت الدفعة ✅" };
}

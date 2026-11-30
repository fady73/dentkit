import type { SupabaseClient } from "@supabase/supabase-js";
import type { PayableOrder } from "@/components/payment-order-fields";
import { allocateOrderPayments, type AllocOrder, type AllocPayment, type OrderPaid } from "@/lib/domain/allocation";
import { formatEGP } from "@/lib/domain/billing";
import { orderCode } from "@/lib/types";
import { totalOf } from "@/lib/domain/pricing";

type OrderRow = {
  id: string;
  doctor_id: string;
  order_pricing: unknown;
  status: string;
  delivered_on: string | null;
  number: number;
};
type PaymentRow = { doctor_id: string; amount: number | string; order_id?: string | null };

// الطلبات اللي لسه عليها فلوس عند الدكتور (الأقدم أولاً)، لاختيار الطلب وقت تسجيل دفعة
export async function loadPayableOrders(supabase: SupabaseClient, doctorId: string): Promise<PayableOrder[]> {
  const [allocations, { data: orders }] = await Promise.all([
    loadOrderAllocations(supabase, [doctorId]),
    supabase
      .from("orders")
      .select("id, number, patient_name")
      .eq("doctor_id", doctorId)
      .is("cancelled_at", null)
      .order("delivered_on", { ascending: true, nullsFirst: false })
      .order("number"),
  ]);
  return (orders ?? [])
    .filter((order) => (allocations[order.id]?.remaining ?? 0) > 0)
    .map((order) => ({
      id: order.id as string,
      remaining: allocations[order.id].remaining,
      label: `${orderCode(order.number)} · ${order.patient_name} · باقي ${formatEGP(allocations[order.id].remaining)}`,
    }));
}

// بيحسب لكل طلب عند الدكتور/الدكاترة دول: اتدفع منه كام وفاضل كام،
// بنفس قاعدة التوزيع في كل الصفحات (الحسابات، الفواتير، الطلبات).
export async function loadOrderAllocations(
  supabase: SupabaseClient,
  doctorIds: readonly string[],
): Promise<Record<string, OrderPaid>> {
  const ids = [...new Set(doctorIds)];
  if (!ids.length) return {};

  const ordersQuery = supabase
    .from("orders")
    .select("id, doctor_id, order_pricing(total_price), status, delivered_on, number")
    .in("doctor_id", ids)
    .is("cancelled_at", null);

  let paymentsResult: { data: PaymentRow[] | null } = await supabase
    .from("payments")
    .select("doctor_id, amount, order_id")
    .in("doctor_id", ids);
  // لو migration 015 لسه ما اتنفذتش، العمود order_id مش موجود
  if (!paymentsResult.data) {
    paymentsResult = await supabase.from("payments").select("doctor_id, amount").in("doctor_id", ids);
  }
  const { data: orders } = await ordersQuery;

  const ordersByDoctor = new Map<string, AllocOrder[]>();
  for (const row of (orders ?? []) as OrderRow[]) {
    const list = ordersByDoctor.get(row.doctor_id) ?? [];
    list.push({
      id: row.id,
      price: totalOf(row.order_pricing),
      delivered: row.status === "delivered" && Boolean(row.delivered_on),
      deliveredOn: row.delivered_on,
      number: row.number,
    });
    ordersByDoctor.set(row.doctor_id, list);
  }

  const paymentsByDoctor = new Map<string, AllocPayment[]>();
  for (const row of (paymentsResult.data ?? [])) {
    const list = paymentsByDoctor.get(row.doctor_id) ?? [];
    list.push({ amount: Number(row.amount), orderId: row.order_id ?? null });
    paymentsByDoctor.set(row.doctor_id, list);
  }

  const result: Record<string, OrderPaid> = {};
  for (const doctorId of ids) {
    const { byOrder } = allocateOrderPayments(ordersByDoctor.get(doctorId) ?? [], paymentsByDoctor.get(doctorId) ?? []);
    Object.assign(result, byOrder);
  }
  return result;
}

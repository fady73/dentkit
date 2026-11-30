import type { SupabaseClient } from "@supabase/supabase-js";
import { monthBounds } from "@/lib/domain/dates";
import { summarizeDoctorMonth, type DoctorMonth } from "@/lib/domain/billing";
import { totalOf } from "@/lib/domain/pricing";

// حساب شهر لكل الدكاترة: القيمة من الطلبات اللي اتسلمت في الشهر (من غير الملغي)،
// والمدفوع من دفعات الشهر.
export async function getMonthLedger(
  supabase: SupabaseClient,
  monthKey: string,
  labId?: string,
): Promise<Record<string, DoctorMonth>> {
  const { start, end } = monthBounds(monthKey);

  const orderQuery = supabase
    .from("orders")
    .select("doctor_id, order_pricing(total_price)")
    .eq("status", "delivered")
    .is("cancelled_at", null)
    .gte("delivered_on", start)
    .lt("delivered_on", end);
  const paymentQuery = supabase.from("payments").select("doctor_id, amount").gte("paid_on", start).lt("paid_on", end);

  // السيرفر (service role) بيحتاج يحدد المعمل، المستخدم العادي RLS بيحدده لوحده
  const [{ data: orders }, { data: payments }] = await Promise.all([
    labId ? orderQuery.eq("lab_id", labId) : orderQuery,
    labId ? paymentQuery.eq("lab_id", labId) : paymentQuery,
  ]);

  const prices: Record<string, number[]> = {};
  const paid: Record<string, number[]> = {};
  for (const row of orders ?? []) (prices[row.doctor_id] ??= []).push(totalOf(row.order_pricing));
  for (const row of payments ?? []) (paid[row.doctor_id] ??= []).push(Number(row.amount));

  const doctorIds = new Set([...Object.keys(prices), ...Object.keys(paid)]);
  const ledger: Record<string, DoctorMonth> = {};
  for (const id of doctorIds) {
    ledger[id] = summarizeDoctorMonth({ prices: prices[id] ?? [], payments: paid[id] ?? [] });
  }
  return ledger;
}

export const EMPTY_MONTH: DoctorMonth = { deliveredCount: 0, billed: 0, paid: 0, remaining: 0 };

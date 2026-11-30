import type { SupabaseClient } from "@supabase/supabase-js";
import { cairoToday, monthKeyOf } from "@/lib/domain/dates";
import { totalOf } from "@/lib/domain/pricing";
import { computeMonthStatement, computeReceivable, type MonthStatement, type Receivable } from "@/lib/domain/receivables";

// أرصدة الدكاترة من السيرفر بس (المستخدم العادي بيشتغل بـ RLS، فالفني بيشوف صفر صفوف).
// الحساب نفسه في computeReceivable / computeMonthStatement، وهنا تحميل البيانات كلها بالترقيم
// (Supabase بيقطع الرد عند 1000 صف، ولو اتقطع الرصيد هيطلع غلط).

const PAGE = 1000;

async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error("balances_load_failed");
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

type OrderRow = { doctor_id: string; delivered_on: string; order_pricing: unknown };
type PaymentRow = { doctor_id: string; amount: number | string; paid_on: string };

export type DoctorLedger = {
  orders: { price: number; deliveredOn: string }[];
  payments: { amount: number; paidOn: string }[];
};

/** الطلبات المسلّمة (من غير الملغي) والدفعات (صافي الردود) لدكاترة معيّنين، أو لكل دكاترة المعمل */
export async function loadDoctorLedgers(
  supabase: SupabaseClient,
  options: { doctorIds?: readonly string[]; labId?: string } = {},
): Promise<Map<string, DoctorLedger>> {
  const { doctorIds, labId } = options;
  const ledgers = new Map<string, DoctorLedger>();
  if (doctorIds && doctorIds.length === 0) return ledgers;
  const ensure = (id: string) => {
    let ledger = ledgers.get(id);
    if (!ledger) {
      ledger = { orders: [], payments: [] };
      ledgers.set(id, ledger);
    }
    return ledger;
  };

  const [orders, payments] = await Promise.all([
    fetchAll<OrderRow>((from, to) => {
      let query = supabase
        .from("orders")
        .select("id, doctor_id, delivered_on, order_pricing(total_price)")
        .eq("status", "delivered")
        .is("cancelled_at", null)
        .not("delivered_on", "is", null);
      if (labId) query = query.eq("lab_id", labId);
      if (doctorIds) query = query.in("doctor_id", [...doctorIds]);
      return query.order("id").range(from, to) as unknown as PromiseLike<{
        data: OrderRow[] | null;
        error: { message: string } | null;
      }>;
    }),
    fetchAll<PaymentRow>((from, to) => {
      let query = supabase.from("payments").select("id, doctor_id, amount, paid_on");
      if (labId) query = query.eq("lab_id", labId);
      if (doctorIds) query = query.in("doctor_id", [...doctorIds]);
      return query.order("id").range(from, to) as unknown as PromiseLike<{
        data: PaymentRow[] | null;
        error: { message: string } | null;
      }>;
    }),
  ]);

  for (const order of orders) {
    ensure(order.doctor_id).orders.push({ price: totalOf(order.order_pricing), deliveredOn: order.delivered_on });
  }
  for (const payment of payments) {
    ensure(payment.doctor_id).payments.push({ amount: Number(payment.amount), paidOn: payment.paid_on });
  }
  return ledgers;
}

const EMPTY: DoctorLedger = { orders: [], payments: [] };

/** الرصيد الإجمالي (والتقادم) لكل دكتور. موجب = عليه، سالب = له رصيد. */
export async function loadDoctorBalances(
  supabase: SupabaseClient,
  options: { doctorIds?: readonly string[]; labId?: string } = {},
): Promise<Map<string, Receivable>> {
  const ledgers = await loadDoctorLedgers(supabase, options);
  const currentMonth = monthKeyOf(cairoToday());
  const result = new Map<string, Receivable>();
  for (const id of options.doctorIds ?? ledgers.keys()) {
    result.set(id, computeReceivable({ ...(ledgers.get(id) ?? EMPTY), currentMonth }));
  }
  return result;
}

/** كشف شهر لدكتور واحد: رصيد أول الشهر (دائن أو مدين) + الشغل - المدفوع = رصيد آخر الشهر */
export async function loadDoctorMonthStatement(
  supabase: SupabaseClient,
  doctorId: string,
  month: string,
): Promise<MonthStatement> {
  const ledgers = await loadDoctorLedgers(supabase, { doctorIds: [doctorId] });
  return computeMonthStatement({ ...(ledgers.get(doctorId) ?? EMPTY), month });
}

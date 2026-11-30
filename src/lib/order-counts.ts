import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { cairoToday } from "@/lib/domain/dates";
import { buildOrderCounts, type OpenOrderRow, type OrderCounts } from "@/lib/domain/order-counts";

// أي استعلام على orders بيتعد لازم يعدّي من هنا، عشان كل الصفحات تحسب بنفس القاعدة (شوف domain/order-counts).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function countedOrders<Q extends { is: (...args: any[]) => any; not: (...args: any[]) => any }>(query: Q): Q {
  return query.is("cancelled_at", null).not("confirmed_at", "is", null) as Q;
}

/** أعداد الطلبات للمعمل الحالي (بالـ RLS). cache = استعلام واحد لكل request حتى لو اتنادت من كذا مكان. */
export const getOrderCounts = cache(async (): Promise<OrderCounts> => {
  const supabase = await createClient();
  const today = cairoToday();
  const head = { count: "exact" as const, head: true };

  const [open, delivered, cancelled, awaiting] = await Promise.all([
    countedOrders(supabase.from("orders").select("status, due_date"))
      .neq("status", "delivered")
      .limit(5000),
    countedOrders(supabase.from("orders").select("id", head)).eq("status", "delivered"),
    supabase.from("orders").select("id", head).not("cancelled_at", "is", null),
    supabase.from("orders").select("id", head).is("cancelled_at", null).is("confirmed_at", null),
  ]);

  return buildOrderCounts({
    openRows: (open.data ?? []) as OpenOrderRow[],
    delivered: delivered.count ?? 0,
    cancelled: cancelled.count ?? 0,
    awaitingConfirmation: awaiting.count ?? 0,
    today,
  });
});

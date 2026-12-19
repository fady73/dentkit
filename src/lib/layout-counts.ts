import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { countedOrders, getOrderCounts } from "@/lib/order-counts";
import type { Role } from "@/lib/domain/status";

// عدد التحويلات اللي مستنية تأكيد المالك (badge السايدبار). الـ RLS بترجّع صفر لأي حد غير المالك.
export const getPendingTransfers = cache(async (): Promise<number> => {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("payment_claims")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return error ? 0 : (count ?? 0);
});

// طلبات الدكاترة الجديدة من صفحة المعمل. المالك بالـ RLS، والفني بالـ service role (عدد بس).
// لو migration 044 مش متطبقة بيرجع صفر.
export const getPendingRequests = cache(async (labId: string, role: Role): Promise<number> => {
  if (role !== "owner" && !hasAdminKey()) return 0;
  const client = role === "owner" ? await createClient() : createAdminClient();
  const { count, error } = await client
    .from("order_requests")
    .select("id", { count: "exact", head: true })
    .eq("lab_id", labId)
    .eq("status", "pending_review");
  return error ? 0 : (count ?? 0);
});

// عدادات الشريط الجانبي والهيدر. بنفس قاعدة العد بتاعة نظرة عامة والطلبات (lib/order-counts).
export const getLayoutCounts = cache(async () => {
  const supabase = await createClient();
  const [counts, received] = await Promise.all([
    getOrderCounts(),
    // طلبات لسه في حالة الاستلام ومتبدأتش
    countedOrders(supabase.from("orders").select("id", { count: "exact", head: true })).eq("status", "receive"),
  ]);
  return { open: counts.open, late: counts.late, received: received.count ?? 0 };
});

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

// صفحة المعمل منشورة وبتستقبل طلبات؟ (عشان خانة "طلبات الصفحة" في السايدبار تظهر بس وقتها)
// المالك بالـ RLS، والفني بالـ service role (قراءة الحالة بس). لو 044 مش متطبقة بيرجع false.
export const getLabPageLive = cache(async (labId: string, role: Role): Promise<boolean> => {
  if (role !== "owner" && !hasAdminKey()) return false;
  const client = role === "owner" ? await createClient() : createAdminClient();
  const { data, error } = await client
    .from("lab_public_pages")
    .select("is_published, accept_requests")
    .eq("lab_id", labId)
    .maybeSingle();
  if (error || !data) return false;
  return data.is_published === true && data.accept_requests === true;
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

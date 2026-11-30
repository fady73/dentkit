import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { cairoToday } from "@/lib/domain/dates";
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

// عدادات الشريط الجانبي والهيدر. cache = استعلام واحد لكل طلب حتى لو اتنادت من أكتر من مكان.
export const getLayoutCounts = cache(async () => {
  const supabase = await createClient();
  const today = cairoToday();

  const [open, late, received] = await Promise.all([
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .neq("status", "delivered")
      .is("cancelled_at", null),
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .neq("status", "delivered")
      .is("cancelled_at", null)
      .lt("due_date", today),
    // طلبات لسه في حالة الاستلام ومتبدأتش
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "receive")
      .is("cancelled_at", null),
  ]);

  return { open: open.count ?? 0, late: late.count ?? 0, received: received.count ?? 0 };
});

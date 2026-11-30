import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { moveRequestFilesToOrder, purgeRequestFiles } from "@/lib/request-files-server";

// يوميًا (طلبات صفحة المعمل بتنزل أوردرات لوحدها، فمفيش طلبات بتنتهي مدتها):
//  1) تنضيف سجل محاولات الإرسال الأقدم من 7 أيام
//  2) مرفقات طلبات نزلت أوردر ولسه ما اتنقلتش بنعيد نقلها
//  3) مرفقات الطلبات اللي اتشالت (أو اترفضت زمان) والملفات اليتيمة (اترفعت من غير ما الطلب يتأكد) بتتمسح
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!hasAdminKey()) return Response.json({ skipped: "service role key missing" });

  const admin = createAdminClient();
  const result = { logsCleaned: true, retried: 0, retryFailed: 0, purged: 0, purgeFailed: 0 };

  const probe = await admin.from("order_requests").select("id", { head: true, count: "exact" }).limit(1);
  if (probe.error) {
    // 044 لسه ما اتطبقتش: مفيش حاجة تتنضف، ومش خطأ نوقع بيه الـ cron
    console.error("[cron order-requests] probe", probe.error.message);
    return Response.json({ skipped: "migration 044 not applied" });
  }

  const logs = await admin
    .from("public_submit_log")
    .delete()
    .lt("created_at", new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString());
  if (logs.error) {
    console.error("[cron order-requests] submit log", logs.error.message);
    result.logsCleaned = false;
  }

  const { data: unmoved } = await admin
    .from("order_request_files")
    .select("request_id, order_requests!inner(status, order_id, lab_id)")
    .is("moved_at", null)
    .eq("order_requests.status", "accepted")
    .limit(200);
  const seen = new Set<string>();
  for (const row of (unmoved ?? []) as unknown as {
    request_id: string;
    order_requests: { order_id: string | null; lab_id: string } | { order_id: string | null; lab_id: string }[];
  }[]) {
    if (seen.has(row.request_id)) continue;
    seen.add(row.request_id);
    const parent = Array.isArray(row.order_requests) ? row.order_requests[0] : row.order_requests;
    if (!parent?.order_id) continue;
    try {
      const moved = await moveRequestFilesToOrder({ requestId: row.request_id, labId: parent.lab_id, orderId: parent.order_id });
      result.retried += moved.moved;
      result.retryFailed += moved.failed;
    } catch (error) {
      console.error("[cron order-requests] move", error);
      result.retryFailed += 1;
    }
  }

  const orphanBefore = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const { data: stale } = await admin
    .from("order_requests")
    .select("id, lab_id")
    .is("files_cleaned_at", null)
    .or(
      `status.in.(rejected,expired),and(status.in.(pending_review,accepted),files_finalized_at.is.null,created_at.lt.${orphanBefore})`,
    )
    .limit(200);
  for (const row of (stale ?? []) as { id: string; lab_id: string }[]) {
    try {
      if (await purgeRequestFiles(row.lab_id, row.id)) {
        await admin.from("order_requests").update({ files_cleaned_at: new Date().toISOString() }).eq("id", row.id);
        result.purged += 1;
      } else {
        result.purgeFailed += 1;
      }
    } catch (error) {
      console.error("[cron order-requests] purge", error);
      result.purgeFailed += 1;
    }
  }

  return Response.json(result);
}

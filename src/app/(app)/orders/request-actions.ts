"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { requireOwner, requireSession } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
import { purgeRequestFiles } from "@/lib/request-files-server";
import { convertLabPageRequest, latestLabPageOrder } from "@/lib/lab-page-orders-server";
import { getPendingRequests } from "@/lib/layout-counts";
import { needsUpgrade } from "@/lib/lab-page-orders";
import { orderCode } from "@/lib/types";

export type RequestActionResult = {
  ok?: string;
  error?: string;
  /** السبب محتاج ترقية الباقة (بيظهر لينك الاشتراك) */
  upgrade?: boolean;
  orderId?: string;
};

const UUID = /^[0-9a-f-]{36}$/;

function refresh() {
  revalidatePath("/orders");
  revalidatePath("/today");
  revalidatePath("/", "layout");
}

/** «حوّله لطلب»: نفس التحويل الأوتوماتيك بالظبط (من غير الحد اليومي) */
export async function retryLabPageRequest(requestId: string): Promise<RequestActionResult> {
  const ctx = await requireOwner();
  if (!UUID.test(String(requestId ?? ""))) return { error: "الطلب مش صحيح." };

  // الطلب لازم يكون تبع معمل المالك (بالـ RLS) قبل ما نشغّل التحويل بالـ service role
  const supabase = await createClient();
  const { data: own } = await supabase.from("order_requests").select("id").eq("id", requestId).eq("lab_id", ctx.lab.id).maybeSingle();
  if (!own) return { error: "الطلب ده مش موجود." };

  const result = await convertLabPageRequest(requestId, { trigger: "retry", actor: { userId: ctx.userId, email: ctx.email } });
  refresh();
  if (!result.ok) return { error: result.message, upgrade: needsUpgrade(result.reason) };
  const code = result.orderNumber ? orderCode(result.orderNumber) : "";
  return {
    ok: result.already ? `الطلب ده نزل أوردر قبل كده${code ? ` (${code})` : ""}.` : `الطلب نزل أوردر${code ? ` ${code}` : ""}.`,
    orderId: result.orderId,
  };
}

/** «تجاهله»: الطلب بيتقفل من غير أوردر وملفاته بتتمسح. مفيش رسالة رفض للدكتور. */
export async function dismissLabPageRequest(requestId: string): Promise<RequestActionResult> {
  const ctx = await requireOwner();
  if (!UUID.test(String(requestId ?? ""))) return { error: "الطلب مش صحيح." };
  if (!hasAdminKey()) return { error: "الخدمة مش متاحة دلوقتي. جرّب تاني بعد شوية." };

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("order_requests")
    .update({ status: "rejected", reviewed_at: new Date().toISOString(), reviewed_by: ctx.userId })
    .eq("id", requestId)
    .eq("lab_id", ctx.lab.id)
    .eq("status", "pending_review")
    .is("order_id", null)
    .select("id, ref_code");
  if (error) {
    console.error("[dismissLabPageRequest]", error.message);
    return { error: "ما قدرناش نشيل الطلب. جرّب تاني." };
  }
  const row = (data ?? [])[0] as { id: string; ref_code: string | null } | undefined;
  if (!row) {
    refresh();
    return { error: "الطلب ده اتعالج قبل كده." };
  }

  try {
    if (await purgeRequestFiles(ctx.lab.id, requestId)) {
      await admin.from("order_requests").update({ files_cleaned_at: new Date().toISOString() }).eq("id", requestId);
    }
  } catch (purgeError) {
    console.error("[dismissLabPageRequest] purge", purgeError);
  }
  try {
    await writeAudit(admin, { userId: ctx.userId, email: ctx.email }, "lab_page_request_dismiss", ctx.lab.id, {
      request_id: requestId,
      ref: row.ref_code,
    });
  } catch (auditError) {
    console.error("[dismissLabPageRequest] audit", auditError);
  }

  refresh();
  return { ok: "الطلب اتشال." };
}

export type LabPageActivity = {
  /** آخر أوردر نزل من صفحة المعمل بعد since (اسم الدكتور بس، من غير موبايل) */
  latest: { orderId: string; doctorName: string; at: string } | null;
  pending: number;
};

/** للتوست اللحظي في /orders: المالك والفني */
export async function labPageActivity(since: string): Promise<LabPageActivity> {
  const ctx = await requireSession();
  const sinceMs = Date.parse(String(since ?? ""));
  const sinceIso = Number.isFinite(sinceMs) ? new Date(sinceMs).toISOString() : new Date(Date.now() - 60_000).toISOString();
  const [latest, pending] = await Promise.all([
    latestLabPageOrder(ctx.lab.id, ctx.role, sinceIso),
    getPendingRequests(ctx.lab.id, ctx.role),
  ]);
  return { latest, pending };
}

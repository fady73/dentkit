// تنفيذ تحويل طلب صفحة المعمل لأوردر بالـ service role (المنطق نفسه في lab-page-convert.ts).
// بعد التحويل: الملفات بتتنقل للأوردر، سجل في audit_log، وإشعار للمالك والفنيين. لو ما اتحوّلش: إشعار للمالك بس.
// للسيرفر بس.

import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { writeAudit } from "@/lib/audit";
import { cairoToday } from "@/lib/domain/dates";
import { notifyLab } from "@/lib/notify";
import { buildNotification, type NotifyParams } from "@/lib/notify-templates";
import { accessFrom, ordersThisCycle } from "@/lib/plan-access";
import { moveRequestFilesToOrder } from "@/lib/request-files-server";
import { convertRequest, type ConvertPorts, type ConvertResult } from "@/lib/lab-page-convert";
import {
  LAB_PAGE_DAILY_WINDOW_MS,
  UNSPECIFIED_WORK_TYPE,
  failureMessage,
  toPendingItem,
  type DoctorCandidate,
  type LabPageRequestRow,
  type PendingReviewItem,
  type WorkTypeRow,
} from "@/lib/lab-page-orders";
import type { Role } from "@/lib/domain/status";

const REQUEST_COLUMNS =
  "id, lab_id, status, ref_code, doctor_name, doctor_phone, clinic_name, patient_name, patient_age, services, teeth, shade, due_date, notes, answers, order_id, created_at";
/** حجز الطلب أثناء التحويل. لو السيرفر وقع في النص الحجز بيخلص لوحده بعد المدة دي */
const CLAIM_TTL_MS = 2 * 60 * 1000;

function adminPorts(admin: SupabaseClient): ConvertPorts {
  return {
    async loadRequest(id) {
      const { data, error } = await admin.from("order_requests").select(REQUEST_COLUMNS).eq("id", id).maybeSingle();
      if (error) throw new Error(`request: ${error.message}`);
      return (data as LabPageRequestRow | null) ?? null;
    },

    async claim(id) {
      const staleBefore = new Date(Date.now() - CLAIM_TTL_MS).toISOString();
      const { data, error } = await admin
        .from("order_requests")
        .update({ reviewed_at: new Date().toISOString() })
        .eq("id", id)
        .eq("status", "pending_review")
        .is("order_id", null)
        .or(`reviewed_at.is.null,reviewed_at.lt.${staleBefore}`)
        .select("id");
      if (error) throw new Error(`claim: ${error.message}`);
      return (data ?? []).length > 0;
    },

    async release(id) {
      await admin.from("order_requests").update({ reviewed_at: null }).eq("id", id).eq("status", "pending_review");
    },

    async labAccess(labId) {
      const { data, error } = await admin.from("labs").select("plan, plan_expires_at").eq("id", labId).maybeSingle();
      if (error || !data) return accessFrom(null, null);
      return accessFrom(data.plan, data.plan_expires_at);
    },

    async ordersUsedThisCycle(labId) {
      return (await ordersThisCycle(admin, labId)).used;
    },

    async convertedLast24h(labId) {
      const since = new Date(Date.now() - LAB_PAGE_DAILY_WINDOW_MS).toISOString();
      const { count, error } = await admin
        .from("order_requests")
        .select("id", { count: "exact", head: true })
        .eq("lab_id", labId)
        .eq("status", "accepted")
        .gte("reviewed_at", since);
      if (error) throw new Error(`daily cap: ${error.message}`);
      return count ?? 0;
    },

    async listDoctors(labId) {
      const { data, error } = await admin
        .from("doctors")
        .select("id, lab_id, name, phone, created_at")
        .eq("lab_id", labId)
        .limit(10000);
      if (error) throw new Error(`doctors: ${error.message}`);
      return (data ?? []) as DoctorCandidate[];
    },

    async doctorOrderStats(labId, doctorIds) {
      const stats = new Map<string, { orders: number; last: string | null }>();
      if (!doctorIds.length) return stats;
      const { data } = await admin
        .from("orders")
        .select("doctor_id, created_at")
        .eq("lab_id", labId)
        .in("doctor_id", doctorIds)
        .order("created_at", { ascending: false })
        .limit(5000);
      for (const row of (data ?? []) as { doctor_id: string; created_at: string }[]) {
        const current = stats.get(row.doctor_id);
        if (current) current.orders += 1;
        else stats.set(row.doctor_id, { orders: 1, last: row.created_at });
      }
      return stats;
    },

    async createDoctor(labId, doctor) {
      // رقم الدكتور بيتحسب في الداتابيز (max + 1): تصادم نادر = نحاول تاني
      for (let attempt = 1; ; attempt += 1) {
        const { data, error } = await admin
          .from("doctors")
          .insert({ lab_id: labId, name: doctor.name, phone: doctor.phone, clinic: doctor.clinic })
          .select("id")
          .single();
        if (!error && data) return data.id as string;
        if (error?.code === "23505" && attempt < 4) continue;
        throw new Error(error?.message ?? "doctor insert failed");
      }
    },

    async deleteDoctor(labId, doctorId) {
      await admin.from("doctors").delete().eq("id", doctorId).eq("lab_id", labId);
    },

    async listWorkTypes(labId) {
      const { data, error } = await admin.from("work_types").select("code, name, is_active").eq("lab_id", labId);
      if (error) throw new Error(`work types: ${error.message}`);
      return (data ?? []) as WorkTypeRow[];
    },

    async ensureUnspecifiedWorkType(labId) {
      await admin.from("work_types").upsert(
        {
          lab_id: labId,
          code: UNSPECIFIED_WORK_TYPE.code,
          name: UNSPECIFIED_WORK_TYPE.name,
          unit_type: "per_case",
          include_pontics: false,
          is_active: true,
          sort_order: 99,
        },
        { onConflict: "lab_id,code", ignoreDuplicates: true },
      );
      const { data } = await admin
        .from("work_types")
        .select("id")
        .eq("lab_id", labId)
        .eq("code", UNSPECIFIED_WORK_TYPE.code)
        .maybeSingle();
      if (data?.id) {
        await admin
          .from("work_type_pricing")
          .upsert({ work_type_id: data.id, lab_id: labId, default_price: 0 }, { onConflict: "work_type_id", ignoreDuplicates: true });
      }
      return UNSPECIFIED_WORK_TYPE.code;
    },

    async insertOrder(order, actorId) {
      // رقم الطلب بيتحسب في الداتابيز (max + 1): لو طلبين خدوا نفس الرقم في نفس اللحظة بنحاول تاني
      for (let attempt = 1; ; attempt += 1) {
        const id = randomUUID();
        const { data, error } = await admin.from("orders").insert({ id, ...order }).select("id, number").single();
        if (!error && data) {
          await admin.from("order_events").insert({
            order_id: id,
            lab_id: order.lab_id,
            actor_id: actorId,
            from_status: null,
            to_status: "receive",
            note: "طلب من صفحة المعمل (نزل أوردر لوحده)",
          });
          return { id: data.id as string, number: (data.number as number | null) ?? null };
        }
        if (error?.code === "23505" && attempt < 4) continue;
        throw new Error(`order insert: ${error?.message ?? "no row"}`);
      }
    },

    async linkRequest(requestId, orderId, actorId) {
      const { data, error } = await admin
        .from("order_requests")
        .update({ status: "accepted", order_id: orderId, reviewed_at: new Date().toISOString(), reviewed_by: actorId })
        .eq("id", requestId)
        .eq("status", "pending_review")
        .is("order_id", null)
        .select("id");
      if (error) throw new Error(`link: ${error.message}`);
      return (data ?? []).length > 0;
    },

    async deleteOrder(orderId) {
      await admin.from("orders").delete().eq("id", orderId);
    },

    async orderNumber(orderId) {
      const { data } = await admin.from("orders").select("number").eq("id", orderId).maybeSingle();
      return (data?.number as number | undefined) ?? null;
    },

    today: () => cairoToday(),
    now: () => new Date().toISOString(),
  };
}

function inBackground(task: () => Promise<unknown>, label: string): void {
  const run = async () => {
    try {
      await task();
    } catch (error) {
      console.error(`[lab-page-orders] ${label}`, error instanceof Error ? error.message : error);
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}

function notificationParams(request: LabPageRequestRow, extra: NotifyParams = {}): NotifyParams {
  return {
    doctorName: request.doctor_name,
    patientName: request.patient_name,
    services: (request.services ?? []).join("، "),
    requestId: request.id,
    ...extra,
  };
}

/**
 * إشعار الداتابيز (submit_lab_page_request بيعمله للمالك) بيتحدّث بالنص والرابط الجديد وبياخد dedupe_key،
 * فـ notifyLab بنفس المفتاح ما بيكرّرهوش للمالك. بيرجّع true لو لقى الصف.
 */
async function rewriteDbNotification(admin: SupabaseClient, request: LabPageRequestRow, params: NotifyParams): Promise<boolean> {
  const content = buildNotification("doctor_order", params, "owner");
  if (!content) return false;
  const { data, error } = await admin
    .from("lab_notifications")
    .update({ title: content.title, body: content.body, url: content.url, dedupe_key: `doctor_order:${request.id}` })
    .eq("lab_id", request.lab_id)
    .eq("kind", "doctor_order")
    .eq("ref_id", request.id)
    .is("dedupe_key", null)
    .select("id");
  if (error) {
    console.error("[lab-page-orders] rewrite notification", error.message);
    return false;
  }
  return (data ?? []).length > 0;
}

async function notifyConverted(admin: SupabaseClient, result: Extract<ConvertResult, { ok: true }>, actorUserId: string | null) {
  const params = notificationParams(result.request, { orderId: result.orderId, orderNumber: result.orderNumber });
  await rewriteDbNotification(admin, result.request, params);
  await notifyLab({
    labId: result.labId,
    kind: "doctor_order",
    params,
    refId: result.requestId,
    dedupeKey: `doctor_order:${result.requestId}`,
    actorUserId,
  });
}

async function notifyPending(admin: SupabaseClient, request: LabPageRequestRow) {
  const params = notificationParams(request, { pending: "1" });
  if (await rewriteDbNotification(admin, request, params)) return;
  const { data: owners } = await admin.from("profiles").select("id").eq("lab_id", request.lab_id).eq("role", "owner");
  const recipients = ((owners ?? []) as { id: string }[]).map((owner) => owner.id);
  if (!recipients.length) return;
  await notifyLab({
    labId: request.lab_id,
    kind: "doctor_order",
    params,
    refId: request.id,
    dedupeKey: `doctor_order:${request.id}`,
    recipients,
  });
}

export type ConvertTrigger = "submit" | "retry";

/**
 * بيحوّل طلب صفحة المعمل لأوردر. submit = أوتوماتيك وقت الإرسال (بالحد اليومي)، retry = المالك ضغط «حوّله لطلب».
 * عمره ما بيرمي: أي مشكلة بترجع { ok: false } والطلب بيفضل معلّق.
 */
export async function convertLabPageRequest(
  requestId: string,
  input: { trigger: ConvertTrigger; actor?: { userId: string; email: string } | null },
): Promise<ConvertResult> {
  if (!hasAdminKey()) return { ok: false, reason: "error", message: failureMessage("error"), request: null };
  const admin = createAdminClient();
  let result: ConvertResult;
  try {
    result = await convertRequest(requestId, adminPorts(admin), {
      enforceDailyCap: input.trigger === "submit",
      actorId: input.actor?.userId ?? null,
    });
  } catch (error) {
    console.error("[lab-page-orders] convert", error instanceof Error ? error.message : error);
    return { ok: false, reason: "error", message: failureMessage("error"), request: null };
  }

  if (result.ok) {
    if (!result.already) {
      const converted = result;
      // ملفات الطلب (لو اترفعت قبل التحويل) بتتنقل لملفات الأوردر. لو فشل، الـ cron بيعيد المحاولة.
      inBackground(() => moveRequestFilesToOrder({ requestId: converted.requestId, labId: converted.labId, orderId: converted.orderId }), "move files");
      inBackground(
        () =>
          writeAudit(
            admin,
            { userId: input.actor?.userId ?? null, email: input.actor?.email ?? null },
            "lab_page_order",
            converted.labId,
            {
              request_id: converted.requestId,
              order_id: converted.orderId,
              order_number: converted.orderNumber,
              doctor_id: converted.doctorId,
              doctor_created: converted.doctorCreated,
              work_type_matched: converted.workTypeMatched,
              trigger: input.trigger,
            },
          ),
        "audit",
      );
      inBackground(() => notifyConverted(admin, converted, input.actor?.userId ?? null), "notify");
    }
    revalidatePath("/orders");
    revalidatePath("/today");
    revalidatePath("/", "layout");
    return result;
  }

  // ما اتحوّلش وقت الإرسال: الطلب بيفضل في شريط "محتاجة مراجعة" والمالك بياخد إشعار
  if (input.trigger === "submit" && result.request && result.request.status === "pending_review") {
    const pending = result.request;
    inBackground(() => notifyPending(admin, pending), "notify pending");
  }
  return result;
}

// ============ القراءة في /orders ============

type Reader = SupabaseClient;

/** المالك بالـ RLS، والفني بالـ service role (حقول من غير موبايل). null لو مفيش طريقة */
async function readerFor(role: Role): Promise<Reader | null> {
  if (role === "owner") return (await createClient()) as unknown as Reader;
  return hasAdminKey() ? createAdminClient() : null;
}

/** الطلبات اللي ما نزلتش أوردر ومحتاجة مراجعة (الأقدم الأول). من غير موبايل الدكتور لأي حد. */
export async function loadPendingReview(labId: string, role: Role, limit = 20): Promise<{ items: PendingReviewItem[]; total: number }> {
  const reader = await readerFor(role);
  if (!reader) return { items: [], total: 0 };
  const { data, count, error } = await reader
    .from("order_requests")
    .select("id, doctor_name, patient_name, services, teeth, created_at", { count: "exact" })
    .eq("lab_id", labId)
    .eq("status", "pending_review")
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) return { items: [], total: 0 };
  const rows = (data ?? []) as Parameters<typeof toPendingItem>[0][];
  return { items: rows.map(toPendingItem), total: count ?? rows.length };
}

/** أنهي أوردرات من دول جت من صفحة المعمل (للعلامة في القايمة) */
export async function labPageOrderIds(labId: string, role: Role, orderIds: string[]): Promise<Set<string>> {
  if (!orderIds.length) return new Set();
  const reader = await readerFor(role);
  if (!reader) return new Set();
  const { data, error } = await reader.from("order_requests").select("order_id").eq("lab_id", labId).in("order_id", orderIds);
  if (error) return new Set();
  return new Set(((data ?? []) as { order_id: string | null }[]).map((row) => row.order_id).filter(Boolean) as string[]);
}

/** صفحة من أوردرات صفحة المعمل (الأحدث الأول) لفلتر "من صفحة المعمل" */
export async function listLabPageOrderIds(
  labId: string,
  role: Role,
  page: number,
  pageSize: number,
): Promise<{ ids: string[]; total: number }> {
  const reader = await readerFor(role);
  if (!reader) return { ids: [], total: 0 };
  const from = (page - 1) * pageSize;
  const { data, count, error } = await reader
    .from("order_requests")
    .select("order_id", { count: "exact" })
    .eq("lab_id", labId)
    .not("order_id", "is", null)
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);
  if (error) return { ids: [], total: 0 };
  return {
    ids: ((data ?? []) as { order_id: string | null }[]).map((row) => row.order_id).filter(Boolean) as string[],
    total: count ?? 0,
  };
}

/** آخر أوردر نزل من صفحة المعمل بعد وقت معيّن (للتوست اللحظي). اسم الدكتور بس، من غير موبايل. */
export async function latestLabPageOrder(
  labId: string,
  role: Role,
  sinceIso: string,
): Promise<{ orderId: string; doctorName: string; at: string } | null> {
  const reader = await readerFor(role);
  if (!reader) return null;
  const { data } = await reader
    .from("order_requests")
    .select("order_id, doctor_name, reviewed_at")
    .eq("lab_id", labId)
    .eq("status", "accepted")
    .not("order_id", "is", null)
    .gt("reviewed_at", sinceIso)
    .order("reviewed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = data as { order_id: string | null; doctor_name: string; reviewed_at: string } | null;
  return row?.order_id ? { orderId: row.order_id, doctorName: row.doctor_name, at: row.reviewed_at } : null;
}

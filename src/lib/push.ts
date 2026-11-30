// إرسال إشعارات الدكتور عن طريق Firebase Cloud Messaging. للسيرفر بس.
// إشعارات حالة الطلب بتتبعت من Edge Function order-push (نفس منطق الإرسال).
// كل محاولة إرسال بتتسجل في push_log عشان نعرف ليه الإشعار وصل أو ما وصلش.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFcmConfigured, sendFcm } from "@/lib/fcm";
import { APP_ICON, BADGE_ICON } from "@/lib/app-icons";
import { accessFrom } from "@/lib/plan-access";
import { hasFeature, type FeatureKey } from "@/lib/plans";

export function isPushConfigured(): boolean {
  return isFcmConfigured();
}

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  /** إشعارات بنفس الـ tag بتستبدل بعض بدل ما تتراكم */
  tag?: string;
  /** نص زرار الإشعار */
  action?: string;
};

export type PushKind = "order_status" | "payment_reminder" | "manual";

// هل باقة المعمل بتفتح الميزة دي (الباقة المدفوعة المنتهية بترجع لباقة التجربة).
// بنستخدمها للإشعارات: doctor_push لأي إشعار للدكتور، وpayment_reminders لتذكيرات الدفع.
export function labHasFeature(plan: unknown, expiresAt: unknown, feature: FeatureKey): boolean {
  return hasFeature(accessFrom(plan, expiresAt), feature);
}

export type PushOutcome = {
  result: "sent" | "failed" | "no_subscription";
  sent: number;
  failed: number;
  removed: number;
};

type LogEntry = { labId: string; orderId?: string | null; doctorId?: string | null; kind: PushKind };
type SubscriptionRow = { id: string; fcm_token: string };
type SubscriptionTable = "push_subscriptions" | "doctor_push_subscriptions";

async function record(supabase: SupabaseClient, entry: LogEntry, outcome: PushOutcome, statusCode: number | null, detail: string | null) {
  try {
    await supabase.from("push_log").insert({
      lab_id: entry.labId,
      order_id: entry.orderId ?? null,
      doctor_id: entry.doctorId ?? null,
      kind: entry.kind,
      result: outcome.result,
      status_code: statusCode,
      detail,
    });
  } catch {
    // تسجيل اللوج ما يوقفش الإرسال
  }
}

/** الحقول اللي الـ service worker (fcm-sw.ts) بيقراها: title, body, url, tag, action */
// الرسالة data فقط (من غير notification) عشان الـ service worker يعرضها بنفسه بالعربي و RTL ومن غير تكرار.
// الأيقونة والرابط جوه الـ data عشان الـ worker والصفحة المفتوحة يعرضوا نفس الشكل.
export function toData(payload: PushPayload): Record<string, string> {
  return {
    title: payload.title,
    body: payload.body,
    url: payload.url,
    tag: payload.tag ?? "",
    action: payload.action ?? "",
    icon: APP_ICON,
    badge: BADGE_ICON,
  };
}

/** جدول توكنات يتمسح منه التوكن اللي انتهى (دكاترة، أو طاقم المعمل) */
export type TokenTable = SubscriptionTable | "lab_push_tokens";
export type TokenTarget = { table: TokenTable; id: string; token: string };
export type SendSummary = {
  sent: number;
  failed: number;
  removed: number;
  lastStatus: number | null;
  lastMessage: string | null;
};
export type FcmSender = typeof sendFcm;

/**
 * بيبعت نفس الرسالة (data فقط) لقايمة توكنات: بيتخطى المكرر، وبيمسح التوكن المنتهي من جدوله،
 * وبيرجّع الأعداد وآخر خطأ. مشترك بين إشعارات الدكتور (sendDoctorPush) وإشعارات الطاقم (notify-dispatch).
 * ما بيسجّلش في push_log: كل مستدعي بيسجّل بطريقته. ممكن يرمي لو فيرباس مش متظبط أو الشبكة وقعت.
 */
export async function sendToTokens(
  supabase: SupabaseClient,
  targets: readonly TokenTarget[],
  payload: PushPayload,
  sender: FcmSender = sendFcm,
): Promise<SendSummary> {
  const seen = new Set<string>();
  let sent = 0;
  let failed = 0;
  let removed = 0;
  let lastStatus: number | null = null;
  let lastMessage: string | null = null;

  for (const { table, id, token } of targets) {
    if (seen.has(token)) continue;
    seen.add(token);

    const result = await sender(token, toData(payload));
    if (result.ok) {
      sent += 1;
      continue;
    }
    lastStatus = result.statusCode;
    lastMessage = `${result.code}: ${result.message}`.slice(0, 200);
    if (result.code === "UNREGISTERED" || result.statusCode === 404) {
      // التوكن انتهى (المستخدم لغى الإشعارات أو مسح بيانات المتصفح): نشيله
      await supabase.from(table).delete().eq("id", id);
      removed += 1;
    } else {
      failed += 1;
    }
  }

  return { sent, failed, removed, lastStatus, lastMessage };
}

async function subscriptionsOf(
  supabase: SupabaseClient,
  table: SubscriptionTable,
  column: string,
  id: string,
): Promise<{ rows: { table: SubscriptionTable; sub: SubscriptionRow }[]; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from(table)
      .select("id, fcm_token")
      .eq(column, id)
      .not("fcm_token", "is", null);
    if (error) return { rows: [], error: error.message };
    return { rows: ((data ?? []) as SubscriptionRow[]).map((sub) => ({ table, sub })), error: null };
  } catch (error) {
    return { rows: [], error: error instanceof Error ? error.message : String(error) };
  }
}

// الدالة دي ما بترميش خطأ: أي مشكلة بتتسجل في اللوج وبترجع النتيجة
async function dispatch(
  supabase: SupabaseClient,
  entry: LogEntry,
  rows: { table: SubscriptionTable; sub: SubscriptionRow }[],
  payload: PushPayload,
  dbError: string | null,
): Promise<PushOutcome> {
  let outcome: PushOutcome = { result: "failed", sent: 0, failed: 0, removed: 0 };
  let statusCode: number | null = null;
  let detail: string | null = null;

  try {
    if (!isPushConfigured()) {
      detail = "حساب Firebase (FIREBASE_SERVICE_ACCOUNT) مش متظبط على السيرفر";
    } else if (dbError) {
      detail = `قراءة الاشتراكات فشلت: ${dbError}`;
    } else if (rows.length === 0) {
      outcome = { result: "no_subscription", sent: 0, failed: 0, removed: 0 };
      detail = "الدكتور مش مفعّل الإشعارات على أي جهاز";
    } else {
      const delivery = await sendToTokens(
        supabase,
        rows.map(({ table, sub }) => ({ table, id: sub.id, token: sub.fcm_token })),
        payload,
      );
      outcome = {
        result: delivery.sent > 0 ? "sent" : "failed",
        sent: delivery.sent,
        failed: delivery.failed,
        removed: delivery.removed,
      };
      statusCode = delivery.lastStatus;
      detail = [
        `اتبعت ${delivery.sent}`,
        `فشل ${delivery.failed}`,
        `اتشال ${delivery.removed}`,
        delivery.lastMessage ? `آخر خطأ: ${delivery.lastMessage}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
    }
  } catch (error) {
    detail = `خطأ داخلي: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
  }

  await record(supabase, entry, outcome, statusCode, detail);
  return outcome;
}

// إشعار للدكتور نفسه (زي تذكير الدفع)
export async function sendDoctorPush(
  supabase: SupabaseClient,
  target: { labId: string; doctorId: string; kind?: "payment_reminder" | "manual" },
  payload: PushPayload,
): Promise<PushOutcome> {
  const entry: LogEntry = { labId: target.labId, doctorId: target.doctorId, kind: target.kind ?? "payment_reminder" };

  // إشعارات الدكتور (doctor_push) من باقة أساسي. لو الصف مش متاح بنسمح.
  const { data: lab } = await supabase
    .from("labs")
    .select("plan, plan_expires_at")
    .eq("id", target.labId)
    .maybeSingle();
  if (lab && !labHasFeature(lab.plan, lab.plan_expires_at, "doctor_push")) {
    const blocked: PushOutcome = { result: "failed", sent: 0, failed: 0, removed: 0 };
    await record(supabase, entry, blocked, null, "إشعارات الدكتور مش متاحة في باقة المعمل الحالية");
    return blocked;
  }

  const subs = await subscriptionsOf(supabase, "doctor_push_subscriptions", "doctor_id", target.doctorId);
  return dispatch(supabase, entry, subs.rows, payload, subs.error);
}

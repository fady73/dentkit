// ربط أحداث التطبيق بمحرك الإشعارات (للسيرفر بس، Phase 4).
// كل الدوال هنا fire-and-forget: بتشتغل بعد ما الرد يترد (after)، وما بترميش أبدًا، فأي فشل في الإشعار
// ما يوقّفش العملية الأساسية. استدعيها بعد ما التعديل في الداتابيز ينجح، ومش قبله.
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { cairoToday } from "@/lib/domain/dates";
import { billingCycle, getLimit } from "@/lib/plans";
import type { LabAccess } from "@/lib/plan-access";
import { dispatchPending, notifyLab, type NotifyInput } from "@/lib/notify";
import { doctorClaimPush, ordersUsageLevel, planLimitNotify } from "@/lib/notify-events";
import { sendDoctorPush } from "@/lib/push";

/** بيشغّل المهمة بعد الرد. برا نطاق طلب (سكريبت أو اختبار) بيشغّلها في الخلفية من غير انتظار. */
export function runAfterResponse(task: () => Promise<void>): void {
  const safe = async () => {
    try {
      await task();
    } catch (error) {
      console.error("[notify-hook]", error instanceof Error ? error.message : error);
    }
  };
  try {
    after(safe);
  } catch {
    void safe();
  }
}

/** بيسجّل الإشعار وبيبعته فورًا (مرة واحدة بعد التسجيل). ما بيرميش. */
export async function deliverNotify(input: NotifyInput): Promise<void> {
  try {
    const result = await notifyLab(input, { deliver: "none" });
    if (result.ok && result.inserted > 0) await dispatchPending();
  } catch (error) {
    console.error("[notify-hook] deliver", input.kind, error instanceof Error ? error.message : error);
  }
}

/** الاستدعاء العادي من الـ actions: بعد نجاح العملية. */
export function fireNotify(input: NotifyInput): void {
  runAfterResponse(() => deliverNotify(input));
}

// ===== حد الطلبات =====

/** الطلبات المسجلة في دورة الـ 30 يوم الحالية للمعمل (زي ordersThisCycle، بـ service role) */
async function ordersUsage(admin: SupabaseClient, labId: string): Promise<{ used: number; start: string }> {
  const today = cairoToday();
  const { data: lab } = await admin.from("labs").select("created_at").eq("id", labId).maybeSingle();
  const anchor = lab?.created_at
    ? new Date(lab.created_at).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" })
    : today;
  const cycle = billingCycle(anchor, today);
  const { count } = await admin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("lab_id", labId)
    .gte("received_on", cycle.start)
    .lt("received_on", cycle.end);
  return { used: count ?? 0, start: cycle.start };
}

/**
 * بعد إضافة طلب (أو بعد ما إضافة اتمنعت بسبب الحد): لو الاستهلاك وصل 80% أو الحد بيبعت للمالك مرة واحدة لكل مستوى في الدورة.
 * blocked = الإضافة اترفضت بسبب الحد (يعني المستوى full حتى لو العدّاد لسه ناقص).
 */
export async function notifyOrdersUsage(input: { labId: string; access: LabAccess; blocked?: boolean }): Promise<void> {
  try {
    const limit = getLimit(input.access, "orders_per_month");
    if (limit === null || !hasAdminKey()) return;
    const usage = await ordersUsage(createAdminClient(), input.labId);
    const level = input.blocked ? "full" : ordersUsageLevel(usage.used, limit);
    if (!level) return;
    await deliverNotify(
      planLimitNotify({ labId: input.labId, limitKey: "orders", level, used: usage.used, limit, period: usage.start }),
    );
  } catch (error) {
    console.error("[notify-hook] orders usage", error instanceof Error ? error.message : error);
  }
}

export function fireOrdersUsage(input: { labId: string; access: LabAccess; blocked?: boolean }): void {
  runAfterResponse(() => notifyOrdersUsage(input));
}

/** حد المستخدمين (الفنيين) منع إضافة أو تفعيل فني: بيبعت للمالك مرة في الشهر. */
export function fireUsersLimit(input: { labId: string; limit: number }): void {
  const period = cairoToday().slice(0, 7).replace("-", "");
  fireNotify(planLimitNotify({ labId: input.labId, limitKey: "users", level: "full", used: input.limit, limit: input.limit, period }));
}

// ===== رد على الدكتور بعد مراجعة الإيصال =====

type ClaimResult = { labId: string; claimId: string; result: "confirmed" | "rejected"; reason?: string | null };

export async function notifyDoctorOfClaim(input: ClaimResult): Promise<void> {
  try {
    if (!hasAdminKey()) return;
    const admin = createAdminClient();
    // الدكتور بيتحدد من الإيصال نفسه (في نفس المعمل) مش من أي حاجة جاية من الفورم
    const { data: claim } = await admin
      .from("payment_claims")
      .select("doctor_id")
      .eq("id", input.claimId)
      .eq("lab_id", input.labId)
      .maybeSingle();
    if (!claim?.doctor_id) return;
    const doctorId = claim.doctor_id as string;
    const [{ data: doctor }, { data: lab }] = await Promise.all([
      admin.from("doctors").select("id, portal_token").eq("id", doctorId).eq("lab_id", input.labId).maybeSingle(),
      admin.from("labs").select("name").eq("id", input.labId).maybeSingle(),
    ]);
    if (!doctor?.portal_token) return;
    // sendDoctorPush بيتأكد من ميزة doctor_push في باقة المعمل وبيسجّل النتيجة في push_log
    await sendDoctorPush(
      admin,
      { labId: input.labId, doctorId, kind: "manual" },
      doctorClaimPush({
        result: input.result,
        labName: lab?.name ?? "",
        portalToken: doctor.portal_token as string,
        claimId: input.claimId,
        reason: input.reason,
      }),
    );
  } catch (error) {
    console.error("[notify-hook] doctor claim", error instanceof Error ? error.message : error);
  }
}

export function fireDoctorClaimPush(input: ClaimResult): void {
  runAfterResponse(() => notifyDoctorOfClaim(input));
}

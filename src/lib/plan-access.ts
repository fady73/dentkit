import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { cairoToday } from "@/lib/domain/dates";
import {
  FEATURE_LABELS,
  billingCycle,
  effectivePlan,
  hasFeature,
  minPlanFor,
  purchasablePlan,
  normalizePlanKey,
  planName,
  type EffectivePlan,
  type FeatureKey,
} from "@/lib/plans";

// LabAccess فيها الباقة الفعلية (plan). استخدم hasFeature(access, ...) و getLimit(access, ...) من plans.ts.
export type LabAccess = EffectivePlan;

// الباقة الفعلية من صف المعمل. لو الصف مش متاح (الاستعلام فشل) بنفتح كل حاجة.
// trialEndsAt: undefined لو عمود trial_ends_at مش متاح (قبل migration 056).
export function accessFrom(plan: unknown, expiresAt: unknown, today = cairoToday(), trialEndsAt?: unknown): LabAccess {
  const key = normalizePlanKey(plan);
  if (!key) return effectivePlan("enterprise", null, today);
  const trial = trialEndsAt === undefined ? undefined : typeof trialEndsAt === "string" ? trialEndsAt : null;
  return effectivePlan(key, typeof expiresAt === "string" ? expiresAt : null, today, trial);
}

// باقة المعمل للمستخدم المسجّل
export const getLabAccess = cache(async (labId: string): Promise<LabAccess> => {
  const supabase = await createClient();
  const withTrial = await supabase.from("labs").select("plan, plan_expires_at, trial_ends_at").eq("id", labId).maybeSingle();
  if (!withTrial.error && withTrial.data) {
    return accessFrom(withTrial.data.plan, withTrial.data.plan_expires_at, cairoToday(), withTrial.data.trial_ends_at);
  }
  // قبل migration 056 العمود مش موجود: نفس السلوك القديم
  const { data, error } = await supabase.from("labs").select("plan, plan_expires_at").eq("id", labId).maybeSingle();
  if (error || !data) return accessFrom(null, null);
  return accessFrom(data.plan, data.plan_expires_at);
});

// باقة المعمل من رابط التتبع (صفحة عامة من غير جلسة)
export async function getTrackAccess(token: string): Promise<LabAccess> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("lab_plan_by_track_token", { p_token: token });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return accessFrom(null, null);
  return accessFrom(row.plan, row.plan_expires_at);
}

// باقة المعمل من رابط كشف الدكتور (صفحة عامة من غير جلسة)
export async function getPortalAccess(token: string): Promise<LabAccess> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("lab_plan_by_portal_token", { p_token: token });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return accessFrom(null, null);
  return accessFrom(row.plan, row.plan_expires_at);
}

// الطلبات اللي اتسجلت في الفترة الحالية (30 يوم من تاريخ التسجيل)، والملغي بيفضل محسوب عشان الإلغاء ما يرجّعش الخانة.
// labId لازم مع الـ service role (مفيش RLS تحدد المعمل).
export async function ordersThisCycle(
  supabase: SupabaseClient,
  labId?: string,
): Promise<{ used: number; start: string; end: string; daysLeft: number }> {
  const today = cairoToday();
  const labQuery = supabase.from("labs").select("created_at");
  const { data: lab } = await (labId ? labQuery.eq("id", labId) : labQuery).maybeSingle();
  const anchor = lab?.created_at
    ? new Date(lab.created_at).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" })
    : today;
  const cycle = billingCycle(anchor, today);
  const ordersQuery = supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .gte("received_on", cycle.start)
    .lt("received_on", cycle.end);
  const { count } = await (labId ? ordersQuery.eq("lab_id", labId) : ordersQuery);
  return { used: count ?? 0, ...cycle };
}

// المستخدمين الشغالين في المعمل
export async function activeUsersCount(supabase: SupabaseClient): Promise<number> {
  const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("active", true);
  return count ?? 0;
}

export const UPGRADE_HINT = "رقّي باقتك وادفع أونلاين من صفحة الاشتراك.";

// خطأ الـ trigger لما المعمل يحاول يضيف طلب من غير اشتراك شغّال (migration 056)
export const SUBSCRIPTION_EXPIRED_ERROR = "subscription_expired";
export const SUBSCRIPTION_EXPIRED_MESSAGE = "فترة التجربة أو الاشتراك خلصت. اشترك من صفحة الاشتراك عشان تكمّل شغلك.";

// فرض الميزة على السيرفر (server actions و routes): بترجّع رسالة لو باقة المعمل مش بتفتح الميزة، وإلا null.
export async function featureBlockedMessage(labId: string, feature: FeatureKey): Promise<string | null> {
  const access = await getLabAccess(labId);
  if (hasFeature(access, feature)) return null;
  return `${FEATURE_LABELS[feature]} متاحة في باقة ${planName(purchasablePlan(minPlanFor(feature)))}. ${UPGRADE_HINT}`;
}

// أخطاء الحدود اللي بيرميها الـ trigger في الداتابيز
export const PLAN_LIMIT_ERROR = "plan_limit_reached";
export const USERS_LIMIT_ERROR = "plan_users_limit_reached";

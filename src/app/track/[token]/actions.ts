"use server";

import { createClient } from "@/lib/supabase/server";

// بيتنادي من صفحة الطلب لما الدكتور يفعّل الإشعارات. الوصول بالتوكن السري بس.
export async function subscribeTrackPush(token: string, fcmToken: string): Promise<{ ok: boolean; error?: string }> {
  if (typeof token !== "string" || typeof fcmToken !== "string") return { ok: false, error: "بيانات ناقصة." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_fcm_subscription", {
    p_token: token,
    p_fcm: fcmToken,
  });
  if (error) return { ok: false, error: "مقدرناش نفعّل الإشعارات دلوقتي." };
  if (!data) return { ok: false, error: "الرابط مش صالح." };
  return { ok: true };
}

// بيسجل حالة الإشعارات على جهاز الدكتور عشان المعمل يشوفها. بيشتغل بتوكن الطلب أو الحساب.
export async function reportPushStatus(
  token: string,
  status: "enabled" | "off" | "denied" | "unsupported",
): Promise<void> {
  if (typeof token !== "string") return;
  const supabase = await createClient();
  await supabase.rpc("report_push_status", { p_token: token, p_status: status });
}

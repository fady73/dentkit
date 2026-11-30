"use server";

import { createClient } from "@/lib/supabase/server";

// الدكتور بيفعّل الإشعارات من صفحة حسابه: بيوصله تحديث كل طلباته وتذكيرات الدفع
export async function subscribePortalPush(token: string, fcmToken: string): Promise<{ ok: boolean; error?: string }> {
  if (typeof token !== "string" || typeof fcmToken !== "string") return { ok: false, error: "بيانات ناقصة." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_doctor_fcm_subscription", {
    p_token: token,
    p_fcm: fcmToken,
  });
  if (error) return { ok: false, error: "مقدرناش نفعّل الإشعارات دلوقتي." };
  if (!data) return { ok: false, error: "الرابط مش صالح." };
  return { ok: true };
}

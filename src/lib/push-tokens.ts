// توكنات إشعارات الموظفين (lab_push_tokens). للسيرفر بس: الـ RPCs مقفولة على service_role.
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";

export type RegisterResult = { ok: true; status: string } | { ok: false; error: string };

const MESSAGES: Record<string, string> = {
  bad_token: "توكن الجهاز مش صالح.",
  bad_platform: "نوع الجهاز مش معروف.",
  user_inactive: "حسابك مش مفعّل.",
  rate_limited: "جرّبت أجهزة كتير في وقت قصير. استنى شوية وجرّب تاني.",
};

export function validToken(token: unknown): token is string {
  return typeof token === "string" && token.length >= 20 && token.length <= 4096 && !/\s/.test(token);
}

export async function registerStaffToken(
  userId: string,
  token: string,
  platform: "web" | "android" | "ios",
  userAgent: string | null,
): Promise<RegisterResult> {
  if (!hasAdminKey()) return { ok: false, error: "الإشعارات مش مفعّلة على السيرفر." };
  const { data, error } = await createAdminClient().rpc("lab_push_register", {
    p_user: userId,
    p_token: token,
    p_platform: platform,
    p_user_agent: userAgent,
  });
  if (error) {
    const key = Object.keys(MESSAGES).find((code) => error.message.includes(code));
    if (!key) console.error("[lab_push_register]", error.message);
    return { ok: false, error: key ? MESSAGES[key] : "ما قدرناش نفعّل الإشعارات. جرّب تاني." };
  }
  return { ok: true, status: String((data as { status?: string } | null)?.status ?? "created") };
}

/** بتمسح توكن الجهاز ده لنفس المستخدم بس. ما بترميش خطأ (تسجيل الخروج ما يتعطلش). */
export async function dropStaffToken(userId: string, token: string): Promise<void> {
  if (!hasAdminKey() || !validToken(token)) return;
  try {
    await createAdminClient().rpc("lab_push_unregister", { p_user: userId, p_token: token });
  } catch (error) {
    console.error("[lab_push_unregister]", error instanceof Error ? error.message : error);
  }
}

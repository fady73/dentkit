"use server";

import { headers } from "next/headers";
import { requireSession } from "@/lib/session";
import { dropStaffToken, registerStaffToken, validToken, type RegisterResult } from "@/lib/push-tokens";

const PLATFORMS = ["web", "android", "ios"] as const;

// تسجيل جهاز الموظف (مالك أو فني) لاستقبال الإشعارات. المستخدم دايمًا هو صاحب الجلسة، مفيش user_id من الفورم.
export async function registerPushToken(token: string, platform: string): Promise<RegisterResult> {
  const ctx = await requireSession();
  if (!validToken(token)) return { ok: false, error: "توكن الجهاز مش صالح." };
  const stored = (PLATFORMS as readonly string[]).includes(platform) ? (platform as (typeof PLATFORMS)[number]) : "web";
  const agent = (await headers()).get("user-agent");
  return registerStaffToken(ctx.userId, token, stored, agent);
}

// إيقاف الإشعارات على الجهاز ده
export async function unregisterPushToken(token: string): Promise<{ ok: true }> {
  const ctx = await requireSession();
  await dropStaffToken(ctx.userId, token);
  return { ok: true };
}

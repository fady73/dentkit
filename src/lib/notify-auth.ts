// حماية /api/internal/notify-dispatch: سر مشترك في هيدر x-notify-secret (NOTIFY_DISPATCH_SECRET)،
// أو Authorization: Bearer CRON_SECRET (نفس نمط Vercel Cron في باقي مسارات /api).
import { createHash, timingSafeEqual } from "node:crypto";

/** مقارنة بوقت ثابت: بنهاش الاتنين الأول عشان الطول ما يتسرّبش */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export type DispatchAuth = "ok" | "missing" | "denied";

export function checkDispatchAuth(request: Request, env: Record<string, string | undefined> = process.env): DispatchAuth {
  const header = request.headers.get("x-notify-secret");
  const bearer = request.headers.get("authorization");
  if (!header && !bearer) return "missing";

  const secret = env.NOTIFY_DISPATCH_SECRET;
  if (header && secret && safeEqual(header, secret)) return "ok";

  const cron = env.CRON_SECRET;
  // نفس صيغة cron-auth.ts (Bearer + CRON_SECRET) لكن بمقارنة بوقت ثابت
  if (bearer && cron && safeEqual(bearer, `Bearer ${cron}`)) return "ok";
  return "denied";
}

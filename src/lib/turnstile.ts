// Cloudflare Turnstile: اختياري. لو المفاتيح مش موجودة الحماية بتبقى honeypot + وقت ملء الفورم + rate limit في الداتابيز،
// ومفيش طلب بيتقفل عشان المفاتيح ناقصة.

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function turnstileSiteKey(): string | null {
  return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null;
}

export function turnstileEnabled(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY);
}

export async function verifyTurnstile(token: string, ip: string | null): Promise<boolean> {
  if (!turnstileEnabled()) return true;
  const secret = process.env.TURNSTILE_SECRET_KEY as string;
  if (!token || token.length > 2048) return false;

  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const response = await fetch(VERIFY_URL, { method: "POST", body, cache: "no-store" });
    // Cloudflare واقع: منقفلش الطلبات، والـ rate limit لسه شغّال
    if (!response.ok) return true;
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch (error) {
    console.error("[turnstile] verify failed", error);
    return true;
  }
}

import { createHmac, timingSafeEqual } from "node:crypto";

// أسرار الـ hash: REQUEST_HASH_SECRET، ولو مش متحدد بنستخدم مفتاح السيرفر (مش بيتبعت لأي حد).
function secret(): string {
  const value = process.env.REQUEST_HASH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!value) throw new Error("REQUEST_HASH_SECRET أو SUPABASE_SERVICE_ROLE_KEY مش موجود");
  return value;
}

export function hmacHex(scope: string, value: string): string {
  return createHmac("sha256", secret()).update(`${scope}:${value}`).digest("hex");
}

export function hashIp(ip: string): string {
  return hmacHex("ip", ip);
}

export function hashPhone(phone: string): string {
  return hmacHex("phone", phone);
}

// بيثبت إن اللي بيقفل رفع الملفات هو نفس اللي أنشأ الطلب (بيتبعت له مرة واحدة بعد الإرسال)
export function finalizeToken(requestId: string): string {
  return hmacHex("finalize", requestId);
}

export function verifyFinalizeToken(requestId: string, token: string): boolean {
  const expected = Buffer.from(finalizeToken(requestId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// أول IP من x-forwarded-for (Vercel بيحط IP العميل أولًا). لو مفيش بنرجّع null.
export function clientIpFrom(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || headers.get("x-real-ip")?.trim() || null;
  return ip && ip.length <= 64 ? ip : null;
}

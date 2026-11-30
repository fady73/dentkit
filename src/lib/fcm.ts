// إرسال إشعارات Firebase Cloud Messaging (HTTP v1) من السيرفر. للسيرفر بس.
// بيقرأ حساب الخدمة من FIREBASE_SERVICE_ACCOUNT (ملف JSON كامل).
import { createSign } from "node:crypto";

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) return null;
    return parsed as ServiceAccount;
  } catch {
    return null;
  }
}

export function isFcmConfigured(): boolean {
  return readServiceAccount() !== null;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function accessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt - 60 > now) return cachedToken.value;

  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claims = Buffer.from(
    JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  ).toString("base64url");

  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(account.private_key, "base64url");

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
    cache: "no-store",
  });
  const json = (await response.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !json.access_token) {
    throw new Error(`Google auth: ${json.error_description ?? response.status}`);
  }
  cachedToken = { value: json.access_token, expiresAt: now + (json.expires_in ?? 3600) };
  return json.access_token;
}

export type FcmResult =
  | { ok: true }
  | { ok: false; statusCode: number; code: string; message: string };

// data فقط (من غير notification)، عشان sw يعرض الإشعار بنفسه بالعربي و RTL
export async function sendFcm(token: string, data: Record<string, string>): Promise<FcmResult> {
  const account = readServiceAccount();
  if (!account) throw new Error("FIREBASE_SERVICE_ACCOUNT مش متظبط");
  const access = await accessToken(account);

  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: { token, data, webpush: { headers: { Urgency: "high", TTL: "86400" } } },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok) return { ok: true };

  const json = (await response.json().catch(() => ({}))) as {
    error?: { message?: string; status?: string; details?: { errorCode?: string }[] };
  };
  const code = json.error?.details?.find((d) => d.errorCode)?.errorCode ?? json.error?.status ?? "UNKNOWN";
  return { ok: false, statusCode: response.status, code, message: json.error?.message ?? response.statusText };
}

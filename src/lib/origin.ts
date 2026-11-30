import { headers } from "next/headers";

// الرابط الأساسي للمنصة في الإنتاج (اللينكات اللي بتتبعت للدكاترة وللمرضى)
const PRODUCTION_ORIGIN = "https://dentkit.app";

// رابط التطبيق الواحد: في الإنتاج دايماً dentkit.app، حتى لو متغير البيئة لسه على دومين قديم.
export async function getAppUrl(): Promise<string> {
  if (process.env.VERCEL_ENV === "production") return PRODUCTION_ORIGIN;
  const requestHeaders = await headers();
  const host = (requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "").split(",")[0]?.trim();
  if (host) {
    const proto = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    return `${proto}://${host}`;
  }
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  return configured || "http://localhost:3000";
}

export async function publicOrigin(): Promise<string> {
  return getAppUrl();
}

export async function getOrigin(): Promise<string> {
  return getAppUrl();
}

// Supabase Edge Function: إشعار للدكتور لما حالة الطلب تتغير، عن طريق Firebase Cloud Messaging.
// بيتنادي من trigger على جدول orders (migration 012) عن طريق pg_net.
// Secrets المطلوبة: FIREBASE_SERVICE_ACCOUNT (ملف JSON كامل من Firebase، زي ما هو).
// SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY بيتحطوا تلقائياً.
import { createClient } from "npm:@supabase/supabase-js@2";

type Status = "receive" | "design" | "manufacture" | "ready" | "delivered";

const STATUS_TEXT: Record<Status, string> = {
  receive: "استلمنا الطلب وبدأنا نجهّزه 📥",
  design: "الطلب في مرحلة التصميم ✏️",
  manufacture: "الطلب في التصنيع دلوقتي ⚙️",
  ready: "الطلب جاهز وهيتسلم قريب ✅",
  delivered: "الطلب اتسلم. شكراً لثقتك 🙏",
};

type ServiceAccount = { project_id: string; client_email: string; private_key: string };
type Sub = { id: string; fcm_token: string; table: string };

const enc = new TextEncoder();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

let cachedToken: { value: string; expiresAt: number } | null = null;

// Access token من Google عن طريق JWT موقّع بمفتاح حساب الخدمة (RS256 بـ WebCrypto)
async function accessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt - 60 > now) return cachedToken.value;

  const header = base64url(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = base64url(
    enc.encode(
      JSON.stringify({
        iss: account.client_email,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600,
      }),
    ),
  );

  const pem = account.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(`${header}.${claims}`)),
  );

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${base64url(signature)}`,
    }),
  });
  const body = (await response.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !body.access_token) {
    throw new Error(`Google auth: ${body.error_description ?? response.status}`);
  }
  cachedToken = { value: body.access_token, expiresAt: now + (body.expires_in ?? 3600) };
  return body.access_token;
}

type FcmResult = { ok: true } | { ok: false; statusCode: number; code: string; message: string };

async function sendFcm(account: ServiceAccount, token: string, data: Record<string, string>): Promise<FcmResult> {
  const access = await accessToken(account);
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { token, data, webpush: { headers: { Urgency: "high", TTL: "86400" } } } }),
  });
  if (response.ok) return { ok: true };

  const body = (await response.json().catch(() => ({}))) as {
    error?: { message?: string; status?: string; details?: { errorCode?: string }[] };
  };
  const code = body.error?.details?.find((d) => d.errorCode)?.errorCode ?? body.error?.status ?? "UNKNOWN";
  return { ok: false, statusCode: response.status, code, message: body.error?.message ?? response.statusText };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  // السر متخزن في Vault، والـ trigger بيبعته في الهيدر
  const { data: expected } = await admin.rpc("push_webhook_secret");
  const provided = req.headers.get("x-push-secret");
  if (!expected || !provided || provided !== expected) return json({ error: "unauthorized" }, 401);

  const { order_id: orderId } = (await req.json().catch(() => ({}))) as { order_id?: string };
  if (!orderId) return json({ error: "order_id" }, 400);

  const { data: order } = await admin
    .from("orders")
    .select("id, number, status, patient_name, lab_id, doctor_id, track_token, cancelled_at, labs(name, plan, plan_expires_at), doctor:doctors(portal_token)")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || order.cancelled_at) return json({ skipped: "order" });

  const lab = Array.isArray(order.labs) ? order.labs[0] : order.labs;

  // إشعارات الدكتور (doctor_push) من باقة أساسي وفوق، والباقة المدفوعة لو انتهت بترجع "تجربة".
  // لازم تطابق src/lib/plans.ts (فيه اختبار بيتأكد). لو عمود الباقة مش موجود بنسمح زي ما كان.
  const PUSH_PLANS = ["basic", "pro", "enterprise"];
  const LEGACY_PLAN_KEYS: Record<string, string> = { starter: "trial", small: "basic", lab: "pro" };
  const labPlan = (lab as { plan?: string; plan_expires_at?: string | null } | null) ?? {};
  const todayCairo = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const expired = Boolean(labPlan.plan_expires_at && labPlan.plan_expires_at < todayCairo);
  const notifyPlan = LEGACY_PLAN_KEYS[labPlan.plan ?? ""] ?? labPlan.plan ?? "enterprise";
  const notifyAllowed = PUSH_PLANS.includes(notifyPlan) && !expired;
  if (!notifyAllowed) return json({ skipped: "plan" });
  const log = async (result: string, statusCode: number | null, detail: string) => {
    await admin.from("push_log").insert({
      lab_id: order.lab_id,
      order_id: order.id,
      doctor_id: order.doctor_id,
      kind: "order_status",
      result,
      status_code: statusCode,
      detail,
    });
  };

  const raw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT");
  let account: ServiceAccount | null = null;
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<ServiceAccount>) : null;
    if (parsed?.project_id && parsed.client_email && parsed.private_key) account = parsed as ServiceAccount;
  } catch {
    account = null;
  }
  if (!account) {
    await log("failed", null, "حساب Firebase (FIREBASE_SERVICE_ACCOUNT) مش متظبط في Secrets بتاعة الـ Edge Function");
    return json({ error: "firebase" }, 500);
  }

  const [orderSubs, doctorSubs] = await Promise.all([
    admin.from("push_subscriptions").select("id, fcm_token").eq("order_id", order.id).not("fcm_token", "is", null),
    order.doctor_id
      ? admin.from("doctor_push_subscriptions").select("id, fcm_token").eq("doctor_id", order.doctor_id).not("fcm_token", "is", null)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const readError = orderSubs.error?.message ?? doctorSubs.error?.message;
  if (readError) {
    await log("failed", null, `قراءة الاشتراكات فشلت: ${readError}`);
    return json({ error: readError }, 500);
  }

  const seen = new Set<string>();
  const subs: Sub[] = [
    ...(orderSubs.data ?? []).map((s) => ({ ...s, table: "push_subscriptions" })),
    ...(doctorSubs.data ?? []).map((s) => ({ ...s, table: "doctor_push_subscriptions" })),
  ].filter((s) => (seen.has(s.fcm_token) ? false : (seen.add(s.fcm_token), true)));

  if (subs.length === 0) {
    await log("no_subscription", null, "الدكتور مش مفعّل الإشعارات على أي جهاز");
    return json({ sent: 0 });
  }

  const doctorRow = Array.isArray(order.doctor) ? order.doctor[0] : order.doctor;
  const portalToken = (doctorRow as { portal_token?: string | null } | null)?.portal_token;
  const patient = typeof order.patient_name === "string" ? order.patient_name.trim() : "";
  const readyBody = patient
    ? `طلب A-${order.number}، المريض ${patient}، جاهز للاستلام.`
    : STATUS_TEXT.ready;
  const data = {
    title: `${lab?.name ?? "المعمل"} · طلب A-${order.number}`,
    body: order.status === "ready" ? readyBody : (STATUS_TEXT[order.status as Status] ?? "في تحديث على طلبك"),
    url: portalToken ? `/d/${portalToken}/orders/${order.id}` : `/track/${order.track_token}`,
    tag: `order-${order.id}`,
    action: "تابع الطلب",
    // نفس أيقونات التطبيق (src/lib/app-icons.ts)
    icon: "/icon.png",
    badge: "/badge",
  };

  let sent = 0;
  let failed = 0;
  let removed = 0;
  let lastStatus: number | null = null;
  let lastMessage: string | null = null;

  for (const sub of subs) {
    const result = await sendFcm(account, sub.fcm_token, data);
    if (result.ok) {
      sent += 1;
      continue;
    }
    lastStatus = result.statusCode;
    lastMessage = `${result.code}: ${result.message}`.slice(0, 200);
    if (result.code === "UNREGISTERED" || result.statusCode === 404) {
      await admin.from(sub.table).delete().eq("id", sub.id);
      removed += 1;
    } else {
      failed += 1;
    }
  }

  const detail = [`اتبعت ${sent}`, `فشل ${failed}`, `اتشال ${removed}`, lastMessage ? `آخر خطأ: ${lastMessage}` : null]
    .filter(Boolean)
    .join(" · ");
  await log(sent > 0 ? "sent" : "failed", lastStatus, detail);

  return json({ sent, failed, removed });
});

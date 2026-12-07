import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type XPayEvent = {
  id?: unknown;
  type?: unknown;
  data?: {
    object?: {
      id?: unknown;
      paymentStatus?: unknown;
      amountTotal?: unknown;
      currency?: unknown;
      paymentIntentId?: unknown;
      metadata?: Record<string, unknown>;
    };
  };
};

function validSignature(raw: string, header: string | null, secret: string): boolean {
  if (!header) return false;
  const values = Object.fromEntries(header.split(",").map((part) => part.trim().split("=", 2)));
  const timestamp = values.t;
  const signature = values.v1;
  if (!timestamp || !signature || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${raw}`).digest("hex");
  const received = Buffer.from(signature, "hex");
  const computed = Buffer.from(expected, "hex");
  return received.length === computed.length && timingSafeEqual(received, computed);
}

export async function POST(request: Request) {
  const secret = process.env.XPAY_WEBHOOK_SECRET;
  if (!secret) return Response.json({ error: "webhook unavailable" }, { status: 503 });

  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("xpay-signature"), secret)) {
    return Response.json({ error: "invalid signature" }, { status: 400 });
  }

  let event: XPayEvent;
  try {
    event = JSON.parse(raw) as XPayEvent;
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }

  const session = event.data?.object;
  const actionable = event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded";
  if (!actionable || session?.paymentStatus !== "paid") return Response.json({ received: true });

  const metadata = session.metadata;
  const eventId = typeof event.id === "string" ? event.id : null;
  const sessionId = typeof session.id === "string" ? session.id : null;
  const labId = typeof metadata?.lab_id === "string" ? metadata.lab_id : null;
  const plan = typeof metadata?.plan === "string" ? metadata.plan : null;
  const months = Number(metadata?.months);
  const amount = typeof session.amountTotal === "number" ? session.amountTotal : null;
  const currency = typeof session.currency === "string" ? session.currency.toUpperCase() : null;
  const intent = typeof session.paymentIntentId === "string" ? session.paymentIntentId : null;
  const paidPlans = new Set(["pro"]);

  if (!eventId || !sessionId || !labId || !plan || !paidPlans.has(plan) || months !== 1 || amount === null || amount <= 0 || currency !== "EGP") {
    return Response.json({ error: "invalid subscription payload" }, { status: 400 });
  }

  const db = createAdminClient();
  const { error } = await db.rpc("fulfill_xpay_subscription", {
    p_event_id: eventId,
    p_session_id: sessionId,
    p_lab_id: labId,
    p_plan: plan,
    p_months: months,
    p_amount_minor: amount,
    p_currency: currency,
    p_payment_intent_id: intent,
  });
  if (error) {
    console.error("[xpay webhook] fulfilment failed", error.message);
    return Response.json({ error: "fulfilment failed" }, { status: 500 });
  }
  return Response.json({ received: true });
}

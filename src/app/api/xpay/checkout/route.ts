import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionState } from "@/lib/session";
import { isPlanKey, type PlanKey } from "@/lib/plans";

export const dynamic = "force-dynamic";

const PAID_PLANS = new Set<PlanKey>(["pro"]);

export async function POST(request: Request) {
  const state = await getSessionState();
  if (state.state !== "ready" || state.ctx.role !== "owner") {
    return NextResponse.redirect(new URL("/login", request.url), 303);
  }

  const form = await request.formData();
  const candidate = String(form.get("plan") ?? "");
  if (!isPlanKey(candidate) || !PAID_PLANS.has(candidate)) {
    return NextResponse.redirect(new URL("/subscription?payment=invalid-plan", request.url), 303);
  }

  const secret = process.env.XPAY_SECRET_KEY;
  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
  if (!secret) {
    console.error("[xpay checkout] missing XPAY_SECRET_KEY");
    return NextResponse.redirect(new URL("/subscription?payment=unavailable", origin), 303);
  }

  // XPay replaces this literal placeholder server-side. URL() would percent-encode
  // its braces and prevent that replacement.
  const returnUrl = `${origin.replace(/\/$/, "")}/subscription/complete/{CHECKOUT_SESSION_ID}`;
  const cancelUrl = new URL("/subscription?payment=cancelled", origin).toString();
  const response = await fetch("https://api.xpay.app/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
      "Idempotency-Key": randomUUID(),
    },
    body: JSON.stringify({
      afterCompletion: { type: "redirect", redirect: { url: returnUrl } },
      cancelUrl,
      submitType: "SUBSCRIBE",
      externalCustomerId: state.ctx.userId,
      customerDetails: { name: state.ctx.fullName, email: state.ctx.email },
      lineItems: [{ priceData: { currency: "EGP", unitAmount: 80_000, productData: { name: "DentKit - Monthly subscription" } }, quantity: 1 }],
      feeConfig: { feesPassThrough: true, vatCollectionEnabled: false },
      metadata: { lab_id: state.ctx.lab.id, plan: candidate, months: "1" },
    }),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as { url?: unknown } | null;
  if (!response.ok || !payload || typeof payload.url !== "string") {
    console.error("[xpay checkout] session creation failed", response.status, payload);
    return NextResponse.redirect(new URL("/subscription?payment=error", origin), 303);
  }
  return NextResponse.redirect(payload.url, 303);
}

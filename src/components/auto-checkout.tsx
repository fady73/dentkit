"use client";

import { useEffect, useRef } from "react";

/** Starts a server-side checkout only after the signed-in subscription page loads. */
export function AutoCheckout() {
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    form.current?.requestSubmit();
  }, []);

  return (
    <form ref={form} action="/api/xpay/checkout" method="post" className="rounded-xl border border-line bg-h-f8f9fc p-5 text-center">
      <input type="hidden" name="plan" value="pro" />
      <p className="font-semibold">جارٍ فتح صفحة الدفع الآمنة…</p>
      <p className="mt-1 text-sm text-muted">سعر الاشتراك 800 جنيه، ورسوم الدفع تظهر قبل التأكيد.</p>
    </form>
  );
}

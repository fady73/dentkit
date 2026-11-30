"use client";

import { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { overpaymentOf } from "@/lib/domain/balance";
import { formatEGP } from "@/lib/domain/billing";
import { parsePriceInput } from "@/lib/domain/pricing";

// خانة مبلغ إيصال الدكتور: بتتملي بالمستحق، وزرار "ادفع المستحق كله"، وتحذير لو المبلغ أكبر من المستحق.
// المستحق (due) جاي من السيرفر، والسيرفر بيتحقق تاني وقت الإرسال (مش بيعتمد على الفورم غير في الموافقة ack_over).
export function ClaimAmountField({ due }: { due: number }) {
  const initial = due > 0 ? String(due) : "";
  const [amount, setAmount] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);

  // بعد إرسال ناجح الفورم بيتفضّى (resetOnSuccess): نرجّع المبلغ للمستحق
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const onReset = () => setAmount(initial);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [initial]);

  const parsed = parsePriceInput(amount);
  const value = parsed.ok && parsed.value != null && parsed.value > 0 ? parsed.value : null;
  const over = value != null ? overpaymentOf(value, due) : null;
  const exceeds = Boolean(over?.exceeds);

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-sm font-medium">المبلغ اللي حوّلته (ج.م)</span>
        <input
          ref={inputRef}
          name="amount"
          required
          inputMode="decimal"
          dir="ltr"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          aria-describedby="claim-amount-hint"
          className="h-11 w-full rounded-lg border border-line bg-h-ffffff px-3 text-sm"
        />
      </label>

      {due > 0 ? (
        <button
          type="button"
          onClick={() => setAmount(String(due))}
          className="inline-flex h-10 items-center rounded-lg border border-brand px-4 text-sm font-semibold text-brand hover:bg-brand/5"
        >
          ادفع المستحق كله ({formatEGP(due)})
        </button>
      ) : null}

      <p id="claim-amount-hint" className="text-[13px] text-muted">
        {due > 0
          ? `المستحق عليك حاليًا ${formatEGP(due)}.`
          : "مفيش مستحقات عليك حاليًا. لو بعتّ مبلغ هيتسجل دفعة مقدمة (رصيد ليك عند المعمل)."}
      </p>

      {exceeds && over ? (
        <div role="alert" className="rounded-xl border border-h-fedf89 bg-h-fffaeb p-3 text-sm text-warn">
          <p className="flex items-start gap-2 font-semibold">
            <TriangleAlert size={18} className="mt-0.5 shrink-0" />
            {due > 0
              ? `المبلغ أكبر من المستحق بـ ${formatEGP(over.excess)}.`
              : `مفيش مستحقات عليك، والمبلغ ${formatEGP(over.excess)} هيتسجل دفعة مقدمة.`}
          </p>
          <p className="mt-1 text-[13px]">
            الزيادة هتتسجل رصيد ليك عند المعمل وتتخصم من الطلبات الجاية. تقدر تعدّل المبلغ، أو تكمّل وتوافق تحت.
          </p>
          <label className="mt-3 flex items-start gap-2 text-[13px] font-medium text-ink">
            <input type="checkbox" name="ack_over" value="1" required className="mt-0.5 size-4 shrink-0" />
            <span>فاهم، كمّل الإرسال</span>
          </label>
        </div>
      ) : null}
    </div>
  );
}

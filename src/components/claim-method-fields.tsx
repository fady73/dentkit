"use client";

import { useEffect, useRef, useState } from "react";
import { DateField } from "@/components/date-field";
import { CLAIM_METHOD_LABELS, METHOD_LABEL_MAX, type ClaimMethod } from "@/lib/domain/payment-claims";

const fieldClass = "h-11 w-full rounded-lg border border-line bg-h-ffffff px-3 text-sm";

// حقول إيصال الدكتور: طريقة الدفع، واسم الطريقة (إجباري لـ "أخرى")، وتاريخ التحويل (اختياري).
export function ClaimMethodFields({ methods }: { methods: ClaimMethod[] }) {
  const [method, setMethod] = useState<ClaimMethod>(methods[0]);
  const [date, setDate] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);

  // بعد إرسال الفورم بنجاح (reset) بنرجّع الحقول زي ما كانت
  useEffect(() => {
    const form = wrapRef.current?.closest("form");
    if (!form) return;
    const onReset = () => {
      setMethod(methods[0]);
      setDate("");
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [methods]);

  return (
    <div ref={wrapRef} className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-sm font-medium">طريقة الدفع</span>
        <select
          name="method"
          value={method}
          onChange={(event) => setMethod(event.target.value as ClaimMethod)}
          className={fieldClass}
        >
          {methods.map((kind) => (
            <option key={kind} value={kind}>
              {CLAIM_METHOD_LABELS[kind]}
            </option>
          ))}
        </select>
      </label>

      {method === "other" ? (
        <label className="block">
          <span className="mb-1 block text-sm font-medium">اسم طريقة الدفع</span>
          <input
            name="method_label"
            required
            minLength={2}
            maxLength={METHOD_LABEL_MAX}
            placeholder="مثلًا: إيداع في الفرع"
            className={fieldClass}
          />
        </label>
      ) : null}

      <div>
        <span className="mb-1 block text-sm font-medium">تاريخ التحويل (اختياري)</span>
        <DateField name="transferred_on" value={date} onChange={setDate} placeholder="لو مختلف عن النهارده" />
      </div>
    </div>
  );
}

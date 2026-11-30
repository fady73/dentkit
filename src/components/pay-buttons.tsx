"use client";

import { useState } from "react";
import type { DoctorPayMethod } from "@/lib/doctor-link";
import { CLAIM_METHOD_LABELS } from "@/lib/domain/payment-claims";

// بيانات التحصيل بتتنسخ بضغطة. الدكتور بيحوّل من تطبيقه وبعدين بيرفع الإيصال تحت.
export function PayButtons({ methods }: { methods: DoctorPayMethod[] }) {
  const [copied, setCopied] = useState<string | null>(null);
  if (!methods.length) return null;

  async function copy(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-2">
      {methods.map((method, index) => {
        const label = CLAIM_METHOD_LABELS[method.kind];
        const primary = index === 0;
        return (
          <button
            key={method.kind}
            type="button"
            onClick={() => copy(method.handle, method.kind)}
            className={`rounded-xl px-4 py-3 text-start text-sm font-semibold ${
              primary ? "bg-brand text-white" : "bg-h-eef6f5 text-brand"
            }`}
          >
            <span className="block">
              {copied === method.kind ? `اتنسخت بيانات ${label}` : `ادفع ${label}`}
            </span>
            <span className="mt-0.5 block text-[13px] font-normal opacity-90" dir="auto">
              {method.handle}
              {method.accountName ? ` · ${method.accountName}` : ""}
            </span>
          </button>
        );
      })}
    </div>
  );
}

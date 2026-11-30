"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import type { DoctorPayMethod } from "@/lib/doctor-link";
import { CLAIM_METHOD_LABELS } from "@/lib/domain/payment-claims";

/** اسم البيانات اللي بتتنسخ لكل طريقة (في رسالة التأكيد وعلى الزرار) */
const HANDLE_LABEL: Record<DoctorPayMethod["kind"], string> = {
  instapay: "العنوان",
  vodafone_cash: "الرقم",
  bank_transfer: "رقم الحساب",
  other: "الطريقة",
};

const TOAST_MS = 2500;

// بيانات الدفع في كارت ثابت لكل طريقة: البيانات والاسم ظاهرين على طول، وزرار "نسخ" جنبهم.
// الدكتور بيحوّل من تطبيقه وبعدين بيرفع الإيصال تحت. رسالة "اتنسخ" تأكيد إضافي بس، مش المكان الوحيد للبيانات.
export function PayButtons({ methods }: { methods: DoctorPayMethod[] }) {
  const [copied, setCopied] = useState<DoctorPayMethod["kind"] | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  if (!methods.length) return null;

  async function copy(method: DoctorPayMethod) {
    try {
      await navigator.clipboard.writeText(method.handle);
    } catch {
      // مفيش صلاحية للـ clipboard: البيانات ظاهرة في الكارت ويقدر ينسخها بإيده
      setToast("ما قدرناش ننسخ. انسخ البيانات من الكارت بإيدك.");
      return;
    }
    setCopied(method.kind);
    setToast(`اتنسخ ${HANDLE_LABEL[method.kind]} بتاع ${CLAIM_METHOD_LABELS[method.kind]}`);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setToast(null);
      setCopied(null);
    }, TOAST_MS);
  }

  return (
    <div className="grid grid-cols-1 gap-2">
      {methods.map((method) => {
        const label = CLAIM_METHOD_LABELS[method.kind];
        const isCopied = copied === method.kind;
        // "أخرى": الخانة اسم الطريقة بس (التعليمات فوق)، فمفيش حاجة تتنسخ
        const copyable = method.kind !== "other";
        return (
          <div key={method.kind} className="rounded-xl border border-line bg-h-ffffff p-4">
            <p className="text-[13px] font-semibold text-brand">ادفع {label}</p>
            <div className="mt-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p
                  className="select-all break-all text-[15px] font-semibold text-ink"
                  dir={method.kind === "other" ? "auto" : "ltr"}
                  style={{ textAlign: "start" }}
                >
                  {method.handle}
                </p>
                {method.accountName ? (
                  <p className="mt-0.5 text-[13px] text-muted" dir="auto">
                    باسم: <span className="font-medium text-ink">{method.accountName}</span>
                  </p>
                ) : null}
              </div>
              {copyable ? (
                <button
                  type="button"
                  onClick={() => void copy(method)}
                  aria-label={`نسخ ${HANDLE_LABEL[method.kind]} بتاع ${label}`}
                  className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                    isCopied ? "bg-ok text-white" : "bg-brand text-white hover:bg-brand-active"
                  }`}
                >
                  {isCopied ? <Check size={16} /> : <Copy size={16} />}
                  {isCopied ? "اتنسخ" : "نسخ"}
                </button>
              ) : null}
            </div>
          </div>
        );
      })}

      {toast ? (
        <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
          <p className="rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-white shadow-lg">{toast}</p>
        </div>
      ) : null}
    </div>
  );
}

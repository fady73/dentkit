"use client";

import { useState } from "react";
import clsx from "clsx";
import { Check, Copy, MessageCircle, Share2 } from "lucide-react";
import { whatsAppLink } from "@/lib/domain/phone";

type Props = {
  url: string;
  shareText: string;
  /** موبايل الدكتور نفسه: "ابعته لنفسك" بيفتح محادثته هو على واتساب */
  selfPhone?: string | null;
  tone?: "light" | "soft";
};

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    // مفيش صلاحية للـ clipboard: نختار النص يدويًا
    const input = document.createElement("input");
    input.value = value;
    document.body.appendChild(input);
    input.select();
    document.execCommand("copy");
    input.remove();
  }
}

export function TrackLinkActions({ url, shareText, selfPhone, tone = "soft" }: Props) {
  const [copied, setCopied] = useState(false);
  const button = clsx(
    "inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-[14px] font-semibold transition active:scale-[0.98]",
    tone === "soft" ? "bg-[var(--lp-soft)] text-[var(--lp-accent)] hover:brightness-95" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
  );
  const whatsapp = selfPhone ? whatsAppLink(selfPhone, shareText) : `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex items-center gap-2 rounded-2xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200">
        <span dir="ltr" className="min-w-0 flex-1 truncate text-start text-[13px] text-slate-500">
          {url.replace(/^https?:\/\//, "")}
        </span>
        <button
          type="button"
          onClick={async () => {
            await copyText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--lp-accent)] px-3 text-[13px] font-semibold text-white transition hover:bg-[var(--lp-accent-hover)]"
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? "اتنسخ" : "انسخ"}
        </button>
      </div>
      <div className="flex gap-2">
        <a href={whatsapp} target="_blank" rel="noreferrer" className={button}>
          <MessageCircle size={17} />
          {selfPhone ? "ابعته لنفسك واتساب" : "ابعته واتساب"}
        </a>
        <button
          type="button"
          onClick={async () => {
            if (typeof navigator.share === "function") {
              try {
                await navigator.share({ title: "متابعة الطلب", text: shareText.replace(url, "").trim(), url });
                return;
              } catch {
                // المستخدم قفل نافذة المشاركة
                return;
              }
            }
            await copyText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className={button}
        >
          <Share2 size={17} />
          مشاركة
        </button>
      </div>
    </div>
  );
}

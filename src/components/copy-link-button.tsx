"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyLinkButton({ url, compact = false, icon = false }: { url: string; compact?: boolean; icon?: boolean }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // مفيش صلاحية للـ clipboard (مثلاً http): نختار النص يدوياً
      const input = document.createElement("input");
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      input.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={icon ? (copied ? "اتنسخ" : "نسخ") : undefined}
      className={
        icon
          ? "inline-flex size-10 shrink-0 items-center justify-center rounded-e-lg text-brand hover:bg-h-f1f3ff"
          : compact
            ? "inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg bg-brand px-3 text-sm font-medium text-white transition-colors hover:bg-brand-active"
            : "inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-h-f1f3ff px-4 text-sm font-medium transition-colors hover:bg-h-c3e7e4"
      }
    >
      {copied ? <Check size={16} className={compact && !icon ? "text-white" : "text-ok"} /> : <Copy size={16} className={compact && !icon ? "text-white" : "text-brand"} />}
      {icon ? null : copied ? "اتنسخ" : compact ? "نسخ" : "نسخ الرابط"}
    </button>
  );
}

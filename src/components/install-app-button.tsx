"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, X } from "lucide-react";
import { isStandalone } from "@/lib/push-env";
import {
  hasDeferredPrompt,
  INSTALL_STEPS,
  installMode,
  promptInstall,
  subscribeInstall,
  wasInstalled,
  type InstallMode,
} from "@/lib/pwa-install";
import { buttonClass } from "@/components/ui";

type Variant = "sidebar" | "button" | "card";

// زرار "نزّل التطبيق": في Chrome/Edge بيفتح نافذة التثبيت على طول، وفي الآيفون (أو أي متصفح تاني)
// بيعرض الخطوات. بيختفي لو التطبيق مفتوح من الأيقونة بالفعل.
export function InstallAppButton({ variant = "button", className }: { variant?: Variant; className?: string }) {
  const hasPrompt = useSyncExternalStore(subscribeInstall, hasDeferredPrompt, () => false);
  const installed = useSyncExternalStore(subscribeInstall, wasInstalled, () => false);
  const [env, setEnv] = useState<{ standalone: boolean; userAgent: string } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setEnv({ standalone: isStandalone(), userAgent: navigator.userAgent });
  }, []);

  if (!env) return null; // قبل ما نعرف الجهاز (وفي السيرفر) منعرضش حاجة
  const mode: InstallMode = installed ? "installed" : installMode({ ...env, hasPrompt });

  if (mode === "installed") {
    return variant === "card" ? (
      <div className={`rounded-xl border border-line bg-h-ffffff p-4 text-sm text-muted ${className ?? ""}`}>
        ✅ التطبيق متثبّت على الجهاز ده.
      </div>
    ) : null;
  }

  async function onClick() {
    if (mode === "prompt") {
      const result = await promptInstall();
      if (result !== "unavailable") return;
    }
    setOpen(true);
  }

  const label = "نزّل التطبيق";
  const trigger =
    variant === "sidebar" ? (
      <button
        type="button"
        onClick={onClick}
        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white ${className ?? ""}`}
      >
        <Download className="h-4 w-4" aria-hidden />
        {label}
      </button>
    ) : variant === "card" ? (
      <div className={`rounded-xl border border-line bg-h-ffffff p-4 ${className ?? ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold">نزّل DentKit على موبايلك أو الكمبيوتر</p>
            <p className="mt-1 text-sm leading-6 text-muted">
              أيقونة على الشاشة الرئيسية، يفتح في شباك لوحده من غير المتصفح، والإشعارات توصلك حتى على الآيفون.
            </p>
          </div>
          <button type="button" onClick={onClick} className={buttonClass("primary")}>
            <Download className="h-4 w-4" aria-hidden />
            {label}
          </button>
        </div>
      </div>
    ) : (
      <button type="button" onClick={onClick} className={`${buttonClass("secondary")} ${className ?? ""}`}>
        <Download className="h-4 w-4" aria-hidden />
        {label}
      </button>
    );

  return (
    <>
      {trigger}
      {open && mode !== "prompt" ? <InstallSteps mode={mode} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function InstallSteps({ mode, onClose }: { mode: Exclude<InstallMode, "installed" | "prompt">; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const title = mode === "manual" ? "إزاي تنزّل التطبيق" : "تنزيل التطبيق على الآيفون";
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-line bg-h-ffffff p-5 text-ink shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            {mode === "manual" ? <Download className="h-5 w-5" aria-hidden /> : <Share className="h-5 w-5" aria-hidden />}
            {title}
          </h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-muted hover:bg-h-f9fafb" aria-label="قفل">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <ol className="mt-4 space-y-3 text-sm leading-7">
          {INSTALL_STEPS[mode].map((step, index) => (
            <li key={step} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        <button type="button" onClick={onClose} className={`${buttonClass("secondary")} mt-5 w-full`}>
          تمام
        </button>
      </div>
    </div>
  );
}

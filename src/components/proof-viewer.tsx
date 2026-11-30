"use client";

import { useEffect, useState } from "react";
import { ExternalLink, ImageOff, X, ZoomIn } from "lucide-react";

// صورة الإيصال: مصغّرة في الصف وبتتفتح كبيرة (الضغط على الصورة بيكبّرها للحجم الكامل).
// الرابط موقّع ومؤقت (signed URL) والـ bucket خاص.
export function ProofViewer({ url, alt, compact = false }: { url: string | null; alt: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  const box = compact ? "size-20 sm:size-24" : "h-32 w-full md:h-36 md:w-44";

  if (!url || broken) {
    return (
      <div
        className={`flex ${box} shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line bg-page text-center text-[11px] text-muted`}
      >
        <ImageOff size={compact ? 18 : 16} />
        {compact ? "مفيش صورة" : "الصورة مش متاحة"}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setFull(false);
          setOpen(true);
        }}
        aria-label="افتح صورة الإيصال بالحجم الكبير"
        className={`group relative block ${box} shrink-0 overflow-hidden rounded-xl border border-line bg-page shadow-sm`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={alt} onError={() => setBroken(true)} className="size-full object-cover transition-transform duration-300 group-hover:scale-105" />
        {compact ? (
          <span className="absolute bottom-1 end-1 flex size-6 items-center justify-center rounded-md bg-black/55 text-white backdrop-blur-sm transition group-hover:bg-black/75">
            <ZoomIn size={14} />
          </span>
        ) : (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/0 text-[12px] font-medium text-white opacity-0 transition group-hover:bg-black/45 group-hover:opacity-100">
            <ZoomIn size={22} />
            اعرض بالحجم الكبير
          </span>
        )}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="صورة الإيصال"
          className="fixed inset-0 z-[100] flex flex-col bg-black/85"
          onClick={() => setOpen(false)}
        >
          <div className="flex items-center justify-between gap-3 p-3 text-white" onClick={(event) => event.stopPropagation()}>
            <p className="truncate text-sm">{alt}</p>
            <div className="flex items-center gap-2">
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-sm hover:bg-white/25"
              >
                <ExternalLink size={15} />
                فتح في تبويب
              </a>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق"
                className="flex size-9 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25"
              >
                <X size={18} />
              </button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={alt}
              onClick={(event) => {
                event.stopPropagation();
                setFull((value) => !value);
              }}
              className={full ? "max-w-none cursor-zoom-out" : "max-h-full max-w-full cursor-zoom-in object-contain"}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}

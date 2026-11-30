"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

// قايمة الموبايل: السايدبار بيتفتح كدرج بدل ما ياخد عرض الشاشة (تحت lg بس)
export function MobileDrawer({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // أي تنقل بيقفل الدرج
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-label="القايمة"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="flex size-11 items-center justify-center rounded-lg text-ink transition-colors hover:bg-page"
      >
        <Menu size={22} />
      </button>

      {open ? (
        <div className="no-print fixed inset-0 z-50 flex">
          <aside
            className="flex w-64 max-w-[80vw] flex-col overflow-y-auto bg-brand-dark py-6 shadow-xl"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("a")) setOpen(false);
            }}
          >
            <button
              type="button"
              aria-label="إغلاق القايمة"
              onClick={() => setOpen(false)}
              className="mb-2 me-3 ms-auto rounded-lg p-2 text-white/80 hover:bg-white/10 hover:text-white"
            >
              <X size={20} />
            </button>
            {children}
          </aside>
          <button type="button" aria-label="إغلاق" onClick={() => setOpen(false)} className="flex-1 bg-black/40" />
        </div>
      ) : null}
    </div>
  );
}

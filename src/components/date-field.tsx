"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { inputClass } from "@/components/ui";

const AR_MONTHS = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];
// الأسبوع بيبدأ بالأحد في مصر
const AR_WEEKDAYS = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];

type Parts = { y: number; m: number; d: number };

function parseIso(value: string): Parts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

function toIso({ y, m, d }: Parts): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function todayParts(): Parts {
  const now = new Date();
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

function formatAr(value: string): string {
  const p = parseIso(value);
  if (!p) return "";
  return `${p.d} ${AR_MONTHS[p.m - 1]} ${p.y}`;
}

// خانات الشهر: null للفراغ قبل أول يوم
function monthCells(y: number, m: number): (number | null)[] {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (number | null)[] = Array(first).fill(null);
  for (let d = 1; d <= days; d += 1) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function DateField({
  name,
  id,
  value,
  defaultValue = "",
  onChange,
  required,
  className,
  placeholder = "اختار التاريخ",
  align = "start",
}: {
  name?: string;
  id?: string;
  /** للتحكم من بره (controlled) */
  value?: string;
  /** لو مش متحكم فيه */
  defaultValue?: string;
  onChange?: (iso: string) => void;
  required?: boolean;
  className?: string;
  placeholder?: string;
  /** الجهة اللي القايمة بتفتح ناحيتها على الديسكتوب. استخدم end للحقول اللي على الشمال في RTL */
  align?: "start" | "end";
}) {
  const controlled = value !== undefined;
  const [inner, setInner] = useState(defaultValue);
  const current = controlled ? (value as string) : inner;

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ y: number; m: number }>(() => {
    const p = parseIso(current) ?? todayParts();
    return { y: p.y, m: p.m };
  });
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (!open) {
      const p = parseIso(current) ?? todayParts();
      setView({ y: p.y, m: p.m });
    }
    setOpen((v) => !v);
  }

  function pick(iso: string) {
    if (!controlled) setInner(iso);
    onChange?.(iso);
    setOpen(false);
  }

  function shift(delta: number) {
    setView((v) => {
      const date = new Date(Date.UTC(v.y, v.m - 1 + delta, 1));
      return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1 };
    });
  }

  const selected = parseIso(current);
  const today = todayParts();
  const cells = monthCells(view.y, view.m);

  return (
    <div ref={wrapRef} className={clsx("relative", className ? "" : "w-full")}>
      {name ? <input type="hidden" name={name} value={current} /> : null}
      <button
        type="button"
        id={id}
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={clsx(
          inputClass,
          "flex cursor-pointer items-center justify-between gap-2 text-start",
          className,
        )}
      >
        <span className={current ? "" : "text-h-98a2b3"}>{current ? formatAr(current) : placeholder}</span>
        <CalendarDays size={18} className="shrink-0 text-muted" />
      </button>

      {open ? (
        <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setOpen(false)} aria-hidden />
      ) : null}
      {open ? (
        <div
          role="dialog"
          aria-label="اختار التاريخ"
          className={clsx(
            "fixed inset-x-4 top-1/2 z-50 mx-auto w-auto max-w-sm -translate-y-1/2 rounded-xl border border-line bg-h-ffffff p-4 shadow-xl md:absolute md:inset-x-auto md:top-full md:mx-0 md:mt-2 md:w-72 md:max-w-none md:translate-y-0 md:p-3 md:shadow-lg",
            align === "end" ? "md:end-0" : "md:start-0",
          )}
        >
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => shift(-1)}
              aria-label="الشهر اللي فات"
              className="rounded-lg p-2.5 text-muted hover:bg-h-f1f3ff hover:text-ink md:p-1.5"
            >
              <ChevronRight size={18} />
            </button>
            <span className="text-sm font-semibold">
              {AR_MONTHS[view.m - 1]} {view.y}
            </span>
            <button
              type="button"
              onClick={() => shift(1)}
              aria-label="الشهر اللي بعده"
              className="rounded-lg p-2.5 text-muted hover:bg-h-f1f3ff hover:text-ink md:p-1.5"
            >
              <ChevronLeft size={18} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted">
            {AR_WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {cells.map((day, index) => {
              if (day === null) return <span key={`blank-${index}`} />;
              const isSelected = selected?.y === view.y && selected?.m === view.m && selected?.d === day;
              const isToday = today.y === view.y && today.m === view.m && today.d === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => pick(toIso({ y: view.y, m: view.m, d: day }))}
                  className={clsx(
                    "h-10 rounded-lg text-sm transition-colors md:h-8",
                    isSelected
                      ? "bg-brand font-semibold text-white"
                      : isToday
                        ? "border border-brand font-medium text-brand hover:bg-h-e6f4f3"
                        : "text-ink hover:bg-h-e6f4f3",
                  )}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-line pt-2 text-sm md:text-[13px]">
            <button type="button" onClick={() => pick(toIso(today))} className="py-1 font-medium text-brand">
              اليوم
            </button>
            {!required ? (
              <button type="button" onClick={() => pick("")} className="text-muted hover:text-danger">
                مسح
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Check, ChevronDown, MapPin, Search } from "lucide-react";
import { inputClass } from "@/components/ui";
import { ALL_CITIES } from "@/lib/egypt-cities";

// قايمة منسدلة بالبحث. تقدر تكتب أي اسم مش في القايمة.

// توحيد الحروف العربية عشان البحث يلاقي الاسم حتى لو اتكتب بهمزة مختلفة أو ة/ه أو ى/ي
function normalizeArabic(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670]/g, "") // التشكيل
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}
export function CityInput({
  name,
  defaultValue,
  className,
  placeholder = "اختار",
  options,
  onChange,
}: {
  name: string;
  defaultValue?: string | null;
  className?: string;
  placeholder?: string;
  /** القايمة اللي تتعرض. لو مش متبعتة بيتعرض كل المدن */
  options?: string[];
  onChange?: (value: string) => void;
}) {
  const list = options ?? ALL_CITIES;
  const [value, setValue] = useState(defaultValue ?? "");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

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
    searchRef.current?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const q = query.trim();
  const nq = normalizeArabic(q);
  const filtered = useMemo(
    () => (nq ? list.filter((item) => normalizeArabic(item).includes(nq)) : list),
    [nq, list],
  );
  const exact = list.some((item) => normalizeArabic(item) === nq);
  const showCustom = q.length > 0 && !exact;

  function pick(item: string) {
    setValue(item);
    setOpen(false);
    setQuery("");
    onChange?.(item);
  }

  function onSearchKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (filtered.length > 0) pick(filtered[0]);
    else if (q) pick(q);
  }

  return (
    <div ref={wrapRef} className="relative w-full">
      <input type="hidden" name={name} value={value} />
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={clsx(inputClass, "flex cursor-pointer items-center justify-between gap-2 text-start", className)}
      >
        <span className={clsx("flex min-w-0 items-center gap-2", value ? "text-ink" : "text-h-98a2b3")}>
          <MapPin size={15} className="shrink-0 text-muted" />
          <span className="truncate">{value || placeholder}</span>
        </span>
        <ChevronDown size={18} className={clsx("shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>

      {open ? (
        <div className="absolute start-0 end-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-line bg-h-ffffff shadow-xl">
          <div className="border-b border-line p-2">
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute inset-y-0 start-3 my-auto text-muted" />
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onSearchKey}
                placeholder="ابحث..."
                className="h-10 w-full rounded-lg bg-h-f1f3ff/60 ps-9 pe-3 text-sm text-ink outline-none ring-brand/30 focus:ring-2"
              />
            </div>
          </div>

          <div role="listbox" className="max-h-72 overflow-y-auto p-1.5">
            {showCustom ? (
              <button
                type="button"
                onClick={() => pick(q)}
                className="mb-1 flex w-full items-center gap-2 rounded-lg border border-dashed border-brand/40 px-3 py-2 text-start text-sm text-brand hover:bg-h-e6f4f3"
              >
                <span className="font-semibold">استخدم «{q}»</span>
                <span className="text-[12px] text-muted">مش في القايمة</span>
              </button>
            ) : null}

            {filtered.map((item) => {
              const selected = item === value;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => pick(item)}
                  className={clsx(
                    "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-sm transition-colors",
                    selected ? "bg-h-e6f4f3 font-semibold text-brand" : "text-ink hover:bg-h-f1f3ff",
                  )}
                >
                  <span className="truncate">{item}</span>
                  {selected ? <Check size={16} className="shrink-0 text-brand" /> : null}
                </button>
              );
            })}

            {filtered.length === 0 && !showCustom ? (
              <p className="px-3 py-6 text-center text-sm text-muted">مفيش نتايج</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

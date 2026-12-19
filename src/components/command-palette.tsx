"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardList, CornerDownLeft, Search, Stethoscope } from "lucide-react";
import clsx from "clsx";
import { searchAll, type SearchResults } from "@/app/(app)/search/actions";
import { STATUS_LABELS, isOrderStatus } from "@/lib/domain/status";

type Item = { key: string; href: string; kind: "order" | "doctor"; title: string; hint: string };

function toItems(results: SearchResults): Item[] {
  return [
    ...results.orders.map<Item>((order) => ({
      key: `o-${order.id}`,
      href: `/orders/${order.id}`,
      kind: "order",
      title: `${order.code} — ${order.patient}`,
      hint: `${order.doctor}${order.doctor ? " · " : ""}${
        order.cancelled ? "ملغى" : isOrderStatus(order.status) ? STATUS_LABELS[order.status] : order.status
      }`,
    })),
    ...results.doctors.map<Item>((doctor) => ({
      key: `d-${doctor.id}`,
      href: `/doctors/${doctor.id}`,
      kind: "doctor",
      title: doctor.name,
      hint: doctor.clinic ?? "دكتور",
    })),
  ];
}

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setItems([]);
    setActive(0);
  }, []);

  // Ctrl+K / Cmd+K و "/" لفتح البحث
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      } else if (event.key === "/" && !typing) {
        event.preventDefault();
        setOpen(true);
      } else if (event.key === "Escape") {
        close();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // بحث متأخر 250ms، وبنتجاهل أي رد قديم
  useEffect(() => {
    if (!open) return;
    const term = query.trim();
    if (!term) return;
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const results = await searchAll(term);
        if (id === requestId.current) {
          setItems(toItems(results));
          setActive(0);
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, open]);

  function go(href: string) {
    close();
    router.push(href);
  }

  function onInputKey(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((value) => (items.length ? (value + 1) % items.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((value) => (items.length ? (value - 1 + items.length) % items.length : 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const selected = items[active];
      if (selected && query.trim()) go(selected.href);
      else if (query.trim()) go(`/orders?q=${encodeURIComponent(query.trim())}`);
    }
  }

  const term = query.trim();

  return (
    <>
      <button
        type="button"
        data-tour="search"
        onClick={() => setOpen(true)}
        className="relative flex h-10 w-full max-w-md items-center rounded-lg border border-h-d0d5dd bg-h-ffffff ps-10 pe-3 text-start text-sm text-h-98a2b3 transition-colors hover:border-brand"
      >
        <Search size={18} className="pointer-events-none absolute inset-y-0 start-3 my-auto text-muted" />
        <span className="flex-1 truncate">رقم طلب، اسم دكتور، أو مريض</span>
        <kbd className="hidden rounded border border-line bg-page px-1.5 py-0.5 text-[11px] text-muted md:inline" dir="ltr">
          Ctrl K
        </kbd>
      </button>

      {open ? (
        <div className="no-print fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh]" onClick={close}>
          <div
            role="dialog"
            aria-label="بحث سريع"
            className="w-full max-w-xl overflow-hidden rounded-xl bg-h-ffffff shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="relative border-b border-line">
              <Search size={20} className="pointer-events-none absolute inset-y-0 start-4 my-auto text-muted" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  if (!event.target.value.trim()) setItems([]);
                }}
                onKeyDown={onInputKey}
                placeholder="ابحث برقم الطلب (A-1042) أو اسم المريض أو الدكتور"
                className="h-14 w-full bg-transparent ps-12 pe-4 text-base outline-none placeholder:text-h-98a2b3"
              />
            </div>

            <ul className="max-h-[50vh] overflow-y-auto p-2">
              {items.map((item, index) => {
                const Icon = item.kind === "order" ? ClipboardList : Stethoscope;
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onMouseEnter={() => setActive(index)}
                      onClick={() => go(item.href)}
                      className={clsx(
                        "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start",
                        index === active ? "bg-h-f1f3ff" : "hover:bg-h-f1f3ff/60",
                      )}
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-h-e9edff text-brand">
                        <Icon size={18} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium">{item.title}</span>
                        <span className="truncate text-[13px] text-muted">{item.hint}</span>
                      </span>
                      {index === active ? <CornerDownLeft size={16} className="text-muted" /> : null}
                    </button>
                  </li>
                );
              })}
              {term && !loading && items.length === 0 ? (
                <li className="px-3 py-8 text-center text-muted">مفيش نتايج لـ «{term}»</li>
              ) : null}
              {!term ? <li className="px-3 py-8 text-center text-muted">اكتب للبحث. Enter يفتح النتيجة، Esc يقفل.</li> : null}
              {term && loading && items.length === 0 ? (
                <li className="px-3 py-8 text-center text-muted">بيدوّر...</li>
              ) : null}
            </ul>

            {term ? (
              <button
                type="button"
                onClick={() => go(`/orders?q=${encodeURIComponent(term)}`)}
                className="flex w-full items-center justify-between border-t border-line bg-h-f1f3ff/50 px-4 py-3 text-sm text-brand hover:bg-h-f1f3ff"
              >
                عرض كل الطلبات المطابقة لـ «{term}»
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

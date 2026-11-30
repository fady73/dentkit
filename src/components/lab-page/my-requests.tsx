"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, History } from "lucide-react";
import clsx from "clsx";
import { cairoToday, formatDateAr } from "@/lib/domain/dates";
import { myRequestsKey, orderNumberText, parseSavedRequests, savedRequestHref, type SavedRequest } from "@/lib/request-tracking";

// "طلباتي": الطلبات اللي الدكتور بعتها للمعمل ده من الجهاز ده (localStorage بس، مفيش حاجة على السيرفر)
export function MyRequests({ slug, refreshKey = 0 }: { slug: string; refreshKey?: number }) {
  const [list, setList] = useState<SavedRequest[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      setList(parseSavedRequests(localStorage.getItem(myRequestsKey(slug))));
    } catch {
      setList([]);
    }
  }, [slug, refreshKey]);

  if (!list.length) return null;

  return (
    <div className="rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-soft)]/60">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-start"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--lp-accent)] shadow-sm">
          <History size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold text-slate-800">طلباتي ({list.length})</span>
          <span className="block text-[12px] text-slate-500">تابع الطلبات اللي بعتها قبل كده من الجهاز ده</span>
        </span>
        <ChevronDown size={18} className={clsx("shrink-0 text-slate-400 transition", open && "rotate-180")} />
      </button>
      {open ? (
        <ul className="divide-y divide-[var(--lp-border)] border-t border-[var(--lp-border)]">
          {list.map((item) => (
            <li key={item.token}>
              <a href={savedRequestHref(slug, item)} className="flex items-center gap-3 px-4 py-3 transition hover:bg-white/60">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-slate-800">{item.services.join("، ") || "طلب"}</span>
                  <span className="block text-[12px] text-slate-500">
                    {orderNumberText(item.orderNumber) ? <span dir="ltr">{orderNumberText(item.orderNumber)} · </span> : null}
                    {formatDateAr(cairoToday(new Date(item.at)))}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 text-[13px] font-semibold text-[var(--lp-accent)]">
                  تابع
                  <ChevronLeft size={15} />
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

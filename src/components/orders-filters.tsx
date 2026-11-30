"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { DateField } from "@/components/date-field";

type Props = { status: string; q: string; from: string; to: string; mine?: boolean };

const fieldClass =
  "h-10 rounded-lg border border-h-d0d5dd bg-h-ffffff text-sm text-ink outline-none focus:border-brand focus:bg-h-ffffff focus:ring-2 focus:ring-brand/15";

function buildHref({ status, q, from, to, mine }: Props) {
  const search = new URLSearchParams();
  if (mine) search.set("mine", "1");
  if (status && status !== "all") search.set("status", status);
  if (q.trim()) search.set("q", q.trim());
  if (from) search.set("from", from);
  if (to) search.set("to", to);
  const qs = search.toString();
  return qs ? `/orders?${qs}` : "/orders";
}

// بحث وتواريخ حية: التواريخ بتتطبّق فوراً، والبحث بعد 300ms من آخر كتابة
export function OrdersFilters({ status, q, from, to, mine }: Props) {
  const router = useRouter();
  const [term, setTerm] = useState(q);

  useEffect(() => {
    if (term.trim() === q.trim()) return;
    const timer = setTimeout(() => {
      router.replace(buildHref({ status, q: term, from, to, mine }), { scroll: false });
    }, 300);
    return () => clearTimeout(timer);
  }, [term, q, status, from, to, mine, router]);

  function applyDates(nextFrom: string, nextTo: string) {
    router.replace(buildHref({ status, q: term, from: nextFrom, to: nextTo, mine }), { scroll: false });
  }

  return (
    <div className="flex flex-col items-stretch gap-3 md:flex-row md:items-center">
      <div className="relative min-w-0 flex-1">
        <Search size={18} className="pointer-events-none absolute inset-y-0 start-3 my-auto text-h-98a2b3" />
        <input
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="رقم، دكتور، أو مريض"
          aria-label="بحث في الطلبات"
          className={`${fieldClass} w-full ps-10 pe-4 placeholder:text-h-98a2b3`}
        />
      </div>
      <div className="grid grid-cols-2 items-center gap-2 md:flex md:shrink-0">
        <span className="col-span-2 whitespace-nowrap text-[13px] font-medium text-ink md:col-span-1">تاريخ التسليم:</span>
        <div className="flex min-w-0 items-center gap-2 text-[13px] text-muted">
          <span>من</span>
          <div className="min-w-0 flex-1 md:w-40 md:flex-none">
            <DateField value={from} onChange={(next) => applyDates(next, to)} placeholder="أي يوم" align="end" />
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-2 text-[13px] text-muted">
          <span>إلى</span>
          <div className="min-w-0 flex-1 md:w-40 md:flex-none">
            <DateField value={to} onChange={(next) => applyDates(from, next)} placeholder="أي يوم" align="end" />
          </div>
        </div>
      </div>
    </div>
  );
}

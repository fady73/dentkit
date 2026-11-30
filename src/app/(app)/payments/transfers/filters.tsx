"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { CalendarRange, ChevronDown, Stethoscope, Wallet, X } from "lucide-react";
import { DateField } from "@/components/date-field";
import {
  CLAIM_METHODS,
  CLAIM_METHOD_LABELS,
  PERIODS,
  PERIOD_LABELS,
  filtersToQuery,
  type TransferFilters,
} from "@/lib/domain/payment-claims";

const BASE = "/payments/transfers";

// بيبني رابط الصفحة بعد تغيير فلتر أو أكتر (والصفحة بترجع للأولى)
function hrefFor(filters: TransferFilters, change: Partial<TransferFilters>): string {
  const next: TransferFilters = { ...filters, ...change, page: 1 };
  if (change.period && change.period !== "custom") {
    next.from = null;
    next.to = null;
  }
  const query = filtersToQuery(next);
  return query ? `${BASE}?${query}` : BASE;
}

const segClass = (active: boolean) =>
  clsx(
    "inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-[13px] font-medium transition-colors",
    active ? "bg-h-ffffff font-semibold text-brand shadow-sm" : "text-muted hover:text-ink",
  );

function SelectField({
  icon: Icon,
  label,
  value,
  onChange,
  children,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  const active = value !== "";
  return (
    <div className="relative min-w-0 sm:w-40">
      <Icon size={15} className={clsx("pointer-events-none absolute start-3 top-1/2 -translate-y-1/2", active ? "text-brand" : "text-muted")} />
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={clsx(
          "h-9 w-full appearance-none truncate rounded-lg border bg-h-ffffff ps-9 pe-8 text-[13px] outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/15",
          active ? "border-brand/50 bg-brand/5 font-medium text-brand" : "border-line text-ink hover:border-h-d0d5dd",
        )}
      >
        {children}
      </select>
      <ChevronDown size={15} className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-muted" />
    </div>
  );
}

// فلاتر الصفحة: كل اختيار بيغيّر الـ URL فورًا (من غير زرار تطبيق)، فالرابط بيتشارك وزرار الرجوع بيشتغل.
export function TransferFiltersForm({
  filters,
  doctors,
}: {
  filters: TransferFilters;
  doctors: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [custom, setCustom] = useState(filters.period === "custom");
  const [from, setFrom] = useState(filters.from ?? "");
  const [to, setTo] = useState(filters.to ?? "");

  const customOpen = custom || filters.period === "custom";
  const activeCount =
    [filters.method, filters.doctor].filter(Boolean).length + (filters.period !== "all" ? 1 : 0);

  function applyCustom() {
    router.push(hrefFor(filters, { period: "custom", from: from || null, to: to || null }), { scroll: false });
  }

  return (
    <section className="no-print rounded-2xl border border-line bg-h-ffffff p-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
        <div
          role="group"
          aria-label="الفترة"
          className="flex max-w-full shrink-0 items-center gap-0.5 overflow-x-auto rounded-xl bg-page p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {PERIODS.filter((period) => period !== "custom").map((period) => (
            <Link
              key={period}
              href={hrefFor(filters, { period })}
              scroll={false}
              aria-pressed={filters.period === period}
              className={segClass(filters.period === period && !customOpen)}
            >
              {PERIOD_LABELS[period]}
            </Link>
          ))}
          <button
            type="button"
            onClick={() => setCustom((value) => !value)}
            aria-pressed={customOpen}
            className={clsx(segClass(customOpen), "gap-1.5")}
          >
            <CalendarRange size={14} />
            {PERIOD_LABELS.custom}
          </button>
        </div>

        <div className="grid w-full grid-cols-2 items-center gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <SelectField
            icon={Wallet}
            label="الطريقة"
            value={filters.method ?? ""}
            onChange={(value) => router.push(hrefFor(filters, { method: (value || null) as TransferFilters["method"] }), { scroll: false })}
          >
            <option value="">كل الطرق</option>
            {CLAIM_METHODS.map((method) => (
              <option key={method} value={method}>
                {CLAIM_METHOD_LABELS[method]}
              </option>
            ))}
          </SelectField>

          <SelectField
            icon={Stethoscope}
            label="الدكتور"
            value={filters.doctor ?? ""}
            onChange={(value) => router.push(hrefFor(filters, { doctor: value || null }), { scroll: false })}
          >
            <option value="">كل الدكاترة</option>
            {doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.name}
              </option>
            ))}
          </SelectField>

          {activeCount > 0 ? (
            <Link
              href={BASE}
              scroll={false}
              className="col-span-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-danger transition-colors hover:bg-danger/10 sm:col-span-1"
            >
              <X size={14} />
              مسح الفلاتر ({activeCount})
            </Link>
          ) : null}
        </div>
      </div>

      {customOpen ? (
        <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl bg-page/70 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-h-344054">من</span>
            <DateField value={from} onChange={setFrom} placeholder="من تاريخ" />
          </div>
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-h-344054">إلى</span>
            <DateField value={to} onChange={setTo} placeholder="لحد تاريخ" align="end" />
          </div>
          <button
            type="button"
            onClick={applyCustom}
            disabled={!from && !to}
            className="h-10 rounded-lg bg-brand px-5 text-sm font-medium text-white transition-colors hover:bg-brand-active disabled:cursor-not-allowed disabled:opacity-50"
          >
            تطبيق
          </button>
        </div>
      ) : null}
    </section>
  );
}

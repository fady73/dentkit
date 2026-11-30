import Link from "next/link";
import clsx from "clsx";
import { formatEGP } from "@/lib/domain/billing";

export type StatusTab = {
  key: string;
  label: string;
  amount: number;
  count: number;
  href: string;
  active: boolean;
  bar: string;
  dot: string;
  pulse?: boolean;
};

export function countLabel(count: number) {
  return count === 0 ? "مفيش إيصالات" : count === 1 ? "إيصال واحد" : `${count} إيصال`;
}

// شريط الحالات: بيعرض الإجماليات وبيشتغل كفلتر بالحالة في نفس الوقت
export function StatusTabs({ tabs }: { tabs: StatusTab[] }) {
  return (
    <nav
      aria-label="حالة التحويلات"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line shadow-[0_1px_2px_rgba(16,24,40,0.04)] md:grid-cols-4"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          scroll={false}
          aria-current={tab.active ? "page" : undefined}
          className={clsx(
            "relative flex flex-col gap-1 bg-h-ffffff px-4 py-3.5 transition-colors",
            tab.active ? "bg-brand/[0.04]" : "hover:bg-page/60",
          )}
        >
          <span className="flex items-center gap-2 text-[13px] font-medium text-muted">
            <span className="relative flex size-2 shrink-0">
              {tab.pulse ? <span className={clsx("absolute inline-flex size-full animate-ping rounded-full opacity-60", tab.dot)} /> : null}
              <span className={clsx("relative inline-flex size-2 rounded-full", tab.dot)} />
            </span>
            {tab.label}
          </span>
          <span className="text-xl font-bold leading-7 tracking-tight tabular-nums sm:text-[22px]">{formatEGP(tab.amount)}</span>
          <span className="text-[12px] text-muted">{countLabel(tab.count)}</span>
          <span
            aria-hidden
            className={clsx("absolute inset-x-0 bottom-0 h-[3px] transition-opacity", tab.bar, tab.active ? "opacity-100" : "opacity-0")}
          />
        </Link>
      ))}
    </nav>
  );
}

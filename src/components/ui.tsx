import Link from "next/link";
import clsx from "clsx";
import { Inbox, type LucideIcon } from "lucide-react";
import type { OrderStatus } from "@/lib/domain/status";
import { STATUS_LABELS, STATUS_TONE } from "@/lib/domain/status";

export const cn = clsx;

export function buttonClass(variant: "primary" | "secondary" | "danger" | "ghost" = "primary", size: "md" | "sm" = "md") {
  return clsx(
    "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap",
    size === "md" ? "h-10 px-4 text-sm" : "h-8 px-3 text-[13px]",
    variant === "primary" && "bg-brand text-white hover:bg-brand-active",
    variant === "secondary" && "border border-line bg-h-ffffff text-ink hover:bg-h-f9fafb",
    variant === "danger" && "border border-h-fda29b bg-h-ffffff text-danger hover:bg-h-fef3f2",
    variant === "ghost" && "text-brand hover:bg-h-eef6f5",
  );
}

export const inputClass =
  "h-10 w-full rounded-lg border border-h-d0d5dd bg-h-ffffff px-3 text-sm text-ink placeholder:text-h-98a2b3 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";

export const textareaClass =
  "w-full rounded-lg border border-h-d0d5dd bg-h-ffffff px-3 py-2 text-sm text-ink placeholder:text-h-98a2b3 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx("rounded-xl border border-line bg-h-ffffff shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_rgba(16,24,40,0.04)]", className)}>
      {children}
    </div>
  );
}

export function CardTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-line px-5 py-4">
      <h2 className="text-base font-semibold">{children}</h2>
      {aside}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-3 sm:gap-4">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold leading-snug sm:text-2xl">{title}</h1>
        {subtitle ? <p className="mt-1.5 max-w-2xl leading-7 text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="no-print flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Field({
  label,
  error,
  hint,
  action,
  children,
}: {
  label: string;
  error?: string;
  hint?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between gap-2 text-sm font-medium text-h-344054">
        {label}
        {action}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[13px] text-muted">{hint}</span> : null}
      {error ? <span className="mt-1 block text-[13px] text-danger">{error}</span> : null}
    </label>
  );
}

const toneClasses = {
  gray: { pill: "bg-h-f2f4f7 text-h-475467", dot: "bg-h-98a2b3" },
  blue: { pill: "bg-h-eff4ff text-info", dot: "bg-info" },
  teal: { pill: "bg-h-e6f4f3 text-brand", dot: "bg-brand" },
  green: { pill: "bg-h-ecfdf3 text-ok", dot: "bg-ok" },
  dark: { pill: "bg-h-e4e7ec text-h-344054", dot: "bg-h-344054" },
  red: { pill: "bg-h-fef3f2 text-danger", dot: "bg-danger" },
  amber: { pill: "bg-h-fffaeb text-warn", dot: "bg-warn" },
} as const;

export function Pill({
  tone,
  children,
  strike,
}: {
  tone: keyof typeof toneClasses;
  children: React.ReactNode;
  strike?: boolean;
}) {
  const classes = toneClasses[tone];
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-medium",
        classes.pill,
        strike && "line-through",
      )}
    >
      <span className={clsx("size-1.5 rounded-full", classes.dot)} />
      {children}
    </span>
  );
}

export function OrderStatusBadge({
  status,
  late,
  cancelled,
}: {
  status: OrderStatus;
  late?: boolean;
  cancelled?: boolean;
}) {
  if (cancelled) {
    return (
      <Pill tone="gray" strike>
        ملغى
      </Pill>
    );
  }
  if (late) return <Pill tone="red">متأخر</Pill>;
  return <Pill tone={STATUS_TONE[status]}>{STATUS_LABELS[status]}</Pill>;
}

export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox,
}: {
  title: string;
  description?: string;
  action?: { href: string; label: string };
  icon?: LucideIcon;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-h-f2f4f7 text-muted">
        <Icon size={22} strokeWidth={1.6} />
      </span>
      <p className="font-medium text-ink">{title}</p>
      {description ? <p className="max-w-sm text-sm leading-6 text-muted">{description}</p> : null}
      {action ? (
        <Link href={action.href} className={clsx(buttonClass("primary"), "mt-2")}>
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}

export function Banner({
  tone,
  children,
}: {
  tone: "warn" | "ok" | "danger";
  children: React.ReactNode;
}) {
  return (
    <div
      className={clsx(
        "mb-6 rounded-lg border px-4 py-3 text-sm",
        tone === "warn" && "border-h-fedf89 bg-h-fffaeb text-warn",
        tone === "ok" && "border-h-abefc6 bg-h-ecfdf3 text-ok",
        tone === "danger" && "border-h-fda29b bg-h-fef3f2 text-danger",
      )}
    >
      {children}
    </div>
  );
}

export const thClass = "px-5 py-3 text-start text-xs font-medium text-h-3e4948 bg-h-f1f3ff whitespace-nowrap";
export const tdClass = "px-5 h-[52px] text-sm";
export const trClass = "transition-colors even:bg-h-f1f3ff/30 hover:bg-h-f1f3ff/70";

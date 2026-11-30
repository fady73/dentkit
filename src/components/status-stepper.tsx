import { Check } from "lucide-react";
import clsx from "clsx";
import { ORDER_STATUSES, STATUS_LABELS, statusIndex, type OrderStatus } from "@/lib/domain/status";

export function StatusStepper({ status }: { status: OrderStatus }) {
  const current = statusIndex(status);
  const total = ORDER_STATUSES.length;
  const delivered = status === "delivered";
  // الشريط يغطي المراحل المنتهية + المرحلة الحالية
  const progress = delivered ? 100 : ((current + 1) / total) * 100;

  return (
    <section className="rounded-xl bg-h-ffffff p-6 shadow-sm">
      <ol className="grid items-center gap-2 sm:gap-4" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}>
        {ORDER_STATUSES.map((step, index) => {
          const done = index < current || (index === current && delivered);
          const active = index === current && !done;
          return (
            <li key={step} className="flex flex-col items-center gap-2">
              <span
                className={clsx(
                  "z-10 flex items-center justify-center rounded-full text-sm font-semibold",
                  done && "size-9 bg-h-c3e7e4 text-brand shadow-sm",
                  active && "size-10 bg-brand text-white shadow-md ring-4 ring-brand/15",
                  !done && !active && "size-9 bg-h-f1f3ff text-h-6e7978",
                )}
              >
                {done ? <Check size={20} /> : index + 1}
              </span>
              <span
                className={clsx(
                  "text-center",
                  active ? "text-base font-semibold text-brand" : done ? "text-sm text-ink" : "text-sm text-h-6e7978",
                )}
              >
                {STATUS_LABELS[step]}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-h-f1f3ff">
        <div className="h-full rounded-full bg-brand transition-all duration-500" style={{ width: `${progress}%` }} />
      </div>
    </section>
  );
}

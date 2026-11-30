import clsx from "clsx";
import { formatEGP } from "@/lib/domain/billing";
import { monthLabel } from "@/lib/domain/dates";
import type { TrendPoint } from "@/lib/domain/expenses";

const LEGEND = [
  { label: "الإيراد (المفوتر)", dot: "bg-brand" },
  { label: "المصروفات", dot: "bg-warn" },
  { label: "الكاش الفعلي", dot: "bg-ok" },
];

// رسم بياني بسيط بأعمدة لآخر شهور: الإيراد والمصروفات والربح
export function TrendChart({ points }: { points: TrendPoint[] }) {
  const max = Math.max(...points.flatMap((p) => [p.billed, p.expenses, Math.abs(p.profit)]), 1);
  const height = (value: number) => `${value > 0 ? Math.max((value / max) * 100, 2) : 0}%`;

  return (
    <div className="w-full" dir="rtl">
      <div className="mb-4 flex flex-wrap gap-4 text-[13px] text-muted">
        {LEGEND.map((item) => (
          <span key={item.label} className="flex items-center gap-1.5">
            <span className={clsx("size-2.5 rounded-full", item.dot)} />
            {item.label}
          </span>
        ))}
      </div>
      <div className="grid w-full gap-3" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
        {points.map((point) => (
          <div key={point.month} className="flex flex-col items-center gap-2">
            <div className="flex h-40 w-full items-end justify-center gap-1 border-b border-line">
              <div
                title={`الإيراد ${formatEGP(point.billed)}`}
                className="w-full max-w-8 flex-1 rounded-t bg-brand [print-color-adjust:exact]"
                style={{ height: height(point.billed) }}
              />
              <div
                title={`المصروفات ${formatEGP(point.expenses)}`}
                className="w-full max-w-8 flex-1 rounded-t bg-warn [print-color-adjust:exact]"
                style={{ height: height(point.expenses) }}
              />
              <div
                title={`الربح ${formatEGP(point.profit)}`}
                className={clsx(
                  "w-full max-w-8 flex-1 rounded-t [print-color-adjust:exact]",
                  point.profit < 0 ? "bg-danger" : "bg-ok",
                )}
                style={{ height: height(Math.abs(point.profit)) }}
              />
            </div>
            <span className="text-[13px] font-medium">{monthLabel(point.month).split(" ")[0]}</span>
            <span className={clsx("text-[12px] font-semibold", point.profit < 0 ? "text-danger" : "text-ok")}>
              {formatEGP(point.profit)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

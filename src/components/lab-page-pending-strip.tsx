"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import clsx from "clsx";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { formatDateTimeAr } from "@/lib/domain/dates";
import type { PendingReviewItem } from "@/lib/lab-page-orders";
import { dismissLabPageRequest, retryLabPageRequest, type RequestActionResult } from "@/app/(app)/orders/request-actions";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

// طلبات صفحة المعمل اللي ما نزلتش أوردر لوحدها (حد الباقة، الحد اليومي، مشكلة). المالك يحوّلها أو يتجاهلها.
// مفيش موبايل دكتور ولا أسعار هنا (الفني بيشوف القايمة من غير أزرار).
export function LabPagePendingStrip({
  items,
  total,
  canManage,
}: {
  items: PendingReviewItem[];
  total: number;
  canManage: boolean;
}) {
  const [result, setResult] = useState<RequestActionResult | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!total) return null;

  const run = (id: string, action: (requestId: string) => Promise<RequestActionResult>) => {
    setBusyId(id);
    setResult(null);
    startTransition(async () => {
      try {
        setResult(await action(id));
      } catch {
        setResult({ error: "حصلت مشكلة. جرّب تاني." });
      } finally {
        setBusyId(null);
      }
    });
  };

  return (
    <section className="mb-4 rounded-xl border border-h-fedf89 bg-h-fffaeb px-4 py-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-warn">
        <AlertTriangle size={16} className="shrink-0" />
        طلبات محتاجة مراجعة ({total})
      </div>
      <p className="mt-1 text-[13px] text-muted">
        طلبات من صفحة المعمل ما نزلتش أوردر لوحدها.{canManage ? " حوّلها لطلب أو تجاهلها." : " صاحب المعمل هيراجعها."}
      </p>

      {result ? (
        <div
          role="status"
          className={clsx(
            "mt-3 flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-[13px]",
            result.error ? "border-h-fda29b bg-h-fef3f2 text-danger" : "border-h-abefc6 bg-h-ecfdf3 text-ok",
          )}
        >
          <span className="space-x-2">
            <span className="font-medium">{result.error ?? result.ok}</span>
            {result.upgrade ? (
              <Link href="/subscription" className="font-semibold text-brand underline underline-offset-4">
                رقّي الباقة
              </Link>
            ) : null}
            {result.orderId ? (
              <Link href={`/orders/${result.orderId}`} className="font-semibold text-brand underline underline-offset-4">
                افتح الطلب
              </Link>
            ) : null}
          </span>
          <button type="button" onClick={() => setResult(null)} aria-label="قفل" className="text-muted hover:text-ink">
            <X size={14} />
          </button>
        </div>
      ) : null}

      <ul className="mt-3 divide-y divide-h-fedf89/70">
        {items.map((item) => {
          const busy = pending && busyId === item.id;
          return (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div className="min-w-0 text-sm">
                <p className="font-medium text-ink">
                  د. {item.doctorName.replace(/^د\.?\s*/, "")}
                  {item.patientName ? <span className="text-muted"> · {item.patientName}</span> : null}
                </p>
                <p className="mt-0.5 text-[12px] text-muted">
                  {[item.services.join("، "), item.teethCount ? formatCount(item.teethCount, NOUNS.tooth) : "", formatDateTimeAr(item.createdAt)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {canManage ? (
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(item.id, retryLabPageRequest)}
                    className={buttonClass("primary", "sm")}
                  >
                    {busy ? <Loader2 size={14} className="animate-spin" /> : null}
                    حوّله لطلب
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      if (window.confirm("تتجاهل الطلب ده؟ مش هينزل أوردر وملفاته هتتمسح.")) run(item.id, dismissLabPageRequest);
                    }}
                    className={buttonClass("ghost", "sm")}
                  >
                    تجاهله
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {total > items.length ? <p className="mt-2 text-[12px] text-muted">وفيه {total - items.length} كمان، هيظهروا لما تخلّص دول.</p> : null}
    </section>
  );
}

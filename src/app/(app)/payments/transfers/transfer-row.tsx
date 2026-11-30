import Link from "next/link";
import clsx from "clsx";
import { CheckCircle2, XCircle } from "lucide-react";
import { ClaimMethodIcon } from "@/components/claim-method-icon";
import { ProofViewer } from "@/components/proof-viewer";
import { formatEGP } from "@/lib/domain/billing";
import { paymentMethodName } from "@/lib/domain/catalog";
import { formatDateAr, formatDateTimeAr } from "@/lib/domain/dates";
import { CLAIM_STATUS_LABELS, defaultPaidOn, type ClaimStatus } from "@/lib/domain/payment-claims";
import { ReviewPanel } from "./review-panel";

export type ClaimRow = {
  id: string;
  doctor_id: string;
  doctor_name: string;
  amount: number;
  confirmed_amount: number | null;
  method: string;
  method_label: string | null;
  reference: string | null;
  transferred_on: string | null;
  proof_path: string;
  status: ClaimStatus;
  reject_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  total_count: number;
};

// ألوان كل حالة: شريط جانبي للصف، والعلامة، والنقطة
export const STATUS_STYLE: Record<ClaimStatus, { stripe: string; badge: string; dot: string; bar: string }> = {
  pending: { stripe: "border-s-warn", badge: "bg-warn/10 text-warn", dot: "bg-warn", bar: "bg-warn" },
  confirmed: { stripe: "border-s-ok", badge: "bg-ok/10 text-ok", dot: "bg-ok", bar: "bg-ok" },
  rejected: { stripe: "border-s-danger", badge: "bg-danger/10 text-danger", dot: "bg-danger", bar: "bg-danger" },
};

function Sep() {
  return <span aria-hidden className="size-1 shrink-0 rounded-full bg-h-d0d5dd" />;
}

// صف تحويل واحد: صورة الإيصال، الدكتور والطريقة، المبلغ والحالة، وتحتهم التفاصيل أو أزرار المراجعة
export function TransferRow({
  row,
  proofUrl,
  today,
  due,
}: {
  row: ClaimRow;
  proofUrl: string | null;
  today: string;
  due: number;
}) {
  const style = STATUS_STYLE[row.status];
  const amount = Number(row.amount);
  const confirmedAmount = row.confirmed_amount == null ? null : Number(row.confirmed_amount);
  const methodName = paymentMethodName(row.method, row.method_label);

  return (
    <li className={clsx("border-s-4 p-3.5 transition-colors hover:bg-page/40 sm:p-4", style.stripe)}>
      <div className="flex items-start gap-3 sm:gap-4">
        <ProofViewer compact url={proofUrl} alt={`إيصال ${row.doctor_name} · ${formatEGP(amount)}`} />

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link href={`/accounts/${row.doctor_id}`} className="block truncate text-[15px] font-semibold leading-6 hover:text-brand">
                {row.doctor_name}
              </Link>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-muted">
                <span className="inline-flex items-center gap-1.5 font-medium text-h-475467">
                  <ClaimMethodIcon method={row.method} size={14} />
                  {methodName}
                </span>
                <Sep />
                <span>{formatDateTimeAr(row.created_at)}</span>
              </div>
            </div>

            <div className="shrink-0 text-end">
              <p className="text-lg font-bold leading-6 tracking-tight tabular-nums sm:text-xl">{formatEGP(amount)}</p>
              <span
                className={clsx(
                  "mt-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
                  style.badge,
                )}
              >
                <span className={clsx("size-1.5 rounded-full", style.dot)} />
                {CLAIM_STATUS_LABELS[row.status]}
              </span>
            </div>
          </div>

          {row.transferred_on || row.reference ? (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted">
              {row.transferred_on ? <span>اتحوّل {formatDateAr(row.transferred_on)}</span> : null}
              {row.transferred_on && row.reference ? <Sep /> : null}
              {row.reference ? (
                <span>
                  رقم العملية <bdi className="font-medium text-ink">{row.reference}</bdi>
                </span>
              ) : null}
            </p>
          ) : null}

          {row.status === "confirmed" ? (
            <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[13px] font-medium text-ok">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>
                اتسجّلت دفعة {formatEGP(confirmedAmount ?? amount)}
                {confirmedAmount != null && confirmedAmount !== amount ? ` (الإيصال كان ${formatEGP(amount)})` : ""}
              </span>
              {row.reviewed_at ? <span className="font-normal text-muted">· {formatDateTimeAr(row.reviewed_at)}</span> : null}
            </p>
          ) : null}

          {row.status === "rejected" ? (
            <p className="mt-2 flex flex-wrap items-start gap-x-1.5 text-[13px] font-medium text-danger">
              <XCircle size={15} className="mt-0.5 shrink-0" />
              <span>{row.reject_reason ? `سبب الرفض: ${row.reject_reason}` : "اترفض"}</span>
              {row.reviewed_at ? <span className="font-normal text-muted">· {formatDateTimeAr(row.reviewed_at)}</span> : null}
            </p>
          ) : null}
        </div>
      </div>

      {row.status === "pending" ? (
        <ReviewPanel claimId={row.id} doctorId={row.doctor_id} amount={amount} due={due} defaultPaidOn={defaultPaidOn(row.transferred_on, today)} />
      ) : null}
    </li>
  );
}

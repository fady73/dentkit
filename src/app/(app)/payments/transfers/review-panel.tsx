"use client";

import { useState } from "react";
import clsx from "clsx";
import { Check, X } from "lucide-react";
import { DateField } from "@/components/date-field";
import { SubmitForm } from "@/components/submit-form";
import { Field, inputClass } from "@/components/ui";
import { overpaymentOf } from "@/lib/domain/balance";
import { formatEGP } from "@/lib/domain/billing";
import { parsePriceInput } from "@/lib/domain/pricing";
import { REJECT_REASON_MAX, REJECT_REASON_PRESETS } from "@/lib/domain/payment-claims";
import { confirmPaymentClaim, rejectPaymentClaim } from "../../accounts/actions";

// أزرار "تأكيد" و"رفض" لإيصال معلّق. التأكيد بيسجّل الدفعة ويخصم من رصيد الدكتور، والرفض بيطلب سبب بيظهر للدكتور.
export function ReviewPanel({
  claimId,
  doctorId,
  amount,
  due,
  defaultPaidOn,
}: {
  claimId: string;
  doctorId: string;
  amount: number;
  /** المستحق على الدكتور دلوقتي (محسوب على السيرفر)، والسيرفر بيتحقق منه تاني عند التأكيد */
  due: number;
  defaultPaidOn: string;
}) {
  const [mode, setMode] = useState<"confirm" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [paidOn, setPaidOn] = useState(defaultPaidOn);
  const [confirmAmount, setConfirmAmount] = useState(String(amount));
  const parsed = parsePriceInput(confirmAmount);
  const value = parsed.ok && parsed.value != null && parsed.value > 0 ? parsed.value : null;
  const over = value != null ? overpaymentOf(value, due) : null;

  return (
    <div className="mt-3 border-t border-line pt-3">
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button
          type="button"
          onClick={() => setMode(mode === "confirm" ? null : "confirm")}
          aria-expanded={mode === "confirm"}
          className={clsx(
            "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-6 text-sm font-semibold transition-colors",
            mode === "confirm" ? "bg-ok text-white shadow-sm ring-2 ring-ok/25" : "bg-ok text-white hover:opacity-90",
          )}
        >
          <Check size={16} />
          تأكيد
        </button>
        <button
          type="button"
          onClick={() => setMode(mode === "reject" ? null : "reject")}
          aria-expanded={mode === "reject"}
          className={clsx(
            "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border px-6 text-sm font-semibold transition-colors",
            mode === "reject"
              ? "border-danger bg-danger text-white shadow-sm ring-2 ring-danger/25"
              : "border-danger/30 bg-h-ffffff text-danger hover:bg-danger/10",
          )}
        >
          <X size={16} />
          رفض
        </button>
      </div>

      {mode === "confirm" ? (
        <SubmitForm action={confirmPaymentClaim} submitLabel="تأكيد وتسجيل الدفعة" className="mt-3 space-y-3 rounded-xl bg-page/70 p-3">
          <input type="hidden" name="claim_id" value={claimId} />
          <input type="hidden" name="doctor_id" value={doctorId} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="المبلغ اللي وصلك فعلًا (ج.م)">
              <input
                name="amount"
                value={confirmAmount}
                onChange={(event) => setConfirmAmount(event.target.value)}
                inputMode="decimal"
                dir="ltr"
                required
                className={inputClass}
              />
            </Field>
            <Field label="تاريخ الدفعة">
              <DateField name="paid_on" value={paidOn} onChange={setPaidOn} required />
            </Field>
          </div>
          <dl className="grid grid-cols-3 gap-2 rounded-lg bg-h-ffffff p-2.5 text-center text-[13px]">
            <div>
              <dt className="text-muted">المستحق</dt>
              <dd className="font-semibold tabular-nums">{formatEGP(due)}</dd>
            </div>
            <div>
              <dt className="text-muted">المدفوع</dt>
              <dd className="font-semibold tabular-nums">{value != null ? formatEGP(value) : "—"}</dd>
            </div>
            <div>
              <dt className="text-muted">الزيادة</dt>
              <dd className={clsx("font-semibold tabular-nums", over?.exceeds ? "text-ok" : "")}>
                {over ? formatEGP(over.excess) : "—"}
              </dd>
            </div>
          </dl>
          {over?.exceeds ? (
            <div role="alert" className="rounded-lg border border-h-fedf89 bg-h-fffaeb p-2.5 text-[13px] text-warn">
              <p className="font-semibold">
                الزيادة {formatEGP(over.excess)} هتتسجّل رصيد للدكتور وتتخصم من فواتيره الجاية.
              </p>
              <label className="mt-2 flex items-start gap-2 font-medium text-ink">
                <input type="checkbox" name="ack_over" value="1" required className="mt-0.5 size-4 shrink-0" />
                <span>تمام، سجّل المبلغ كامل والزيادة رصيد للدكتور</span>
              </label>
            </div>
          ) : null}
          <p className="text-[13px] text-muted">
            الدفعة هتتسجّل في المدفوعات وتتخصم من رصيد الدكتور. التاريخ الافتراضي هو تاريخ التحويل لو الدكتور كتبه. لو المبلغ اللي وصلك
            أقل أو أكتر، عدّله فوق.
          </p>
        </SubmitForm>
      ) : null}

      {mode === "reject" ? (
        <SubmitForm action={rejectPaymentClaim} submitLabel="رفض الإيصال" variant="danger" className="mt-3 space-y-3 rounded-xl bg-page/70 p-3">
          <input type="hidden" name="claim_id" value={claimId} />
          <input type="hidden" name="doctor_id" value={doctorId} />
          <Field label="سبب الرفض (إجباري، بيظهر للدكتور في رابطه)">
            <input
              name="reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required
              minLength={3}
              maxLength={REJECT_REASON_MAX}
              dir="auto"
              className={inputClass}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            {REJECT_REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className="rounded-full border border-line bg-h-ffffff px-3 py-1 text-[13px] text-muted hover:border-brand hover:text-brand"
              >
                {preset}
              </button>
            ))}
          </div>
        </SubmitForm>
      ) : null}
    </div>
  );
}

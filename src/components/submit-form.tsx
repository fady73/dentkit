"use client";

import { useActionState, useEffect, useRef } from "react";
import type { ActionState } from "@/lib/action-state";
import { buttonClass } from "@/components/ui";
import clsx from "clsx";

type Props = {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  children: React.ReactNode;
  className?: string;
  fullWidth?: boolean;
  variant?: "primary" | "secondary" | "danger";
  cancelHref?: string;
  /** يظهر جنب زر الإرسال */
  footerExtra?: React.ReactNode;
  /** مسافة زر الإرسال. الافتراضي mt-5 */
  footerClassName?: string;
  resetOnSuccess?: boolean;
};

export function SubmitForm({
  action,
  submitLabel,
  children,
  className,
  fullWidth,
  variant = "primary",
  footerExtra,
  footerClassName,
  resetOnSuccess,
}: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);

  // resetOnSuccess: بعد النجاح الـ form بيتفضّى (الحقول والملفات المرفوعة) عشان محدش يبعت نفس الحاجة مرتين
  useEffect(() => {
    if (resetOnSuccess && state?.ok) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form ref={formRef} action={formAction} className={className}>
      {children}
      {state?.error ? (
        <p role="alert" className="mt-4 rounded-lg border border-h-fda29b bg-h-fef3f2 px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      ) : null}
      {state?.ok ? (
        <p className="mt-4 rounded-lg border border-h-abefc6 bg-h-ecfdf3 px-3 py-2 text-sm text-ok">{state.ok}</p>
      ) : null}
      <div className={footerClassName ?? clsx("mt-5 flex items-center gap-3", fullWidth && "flex-col items-stretch")}>
        <button type="submit" disabled={pending} className={clsx(buttonClass(variant), fullWidth && "w-full")}>
          {pending ? "لحظة..." : submitLabel}
        </button>
        {footerExtra}
      </div>
    </form>
  );
}

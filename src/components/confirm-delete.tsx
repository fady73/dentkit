"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2, Trash2, TriangleAlert, X } from "lucide-react";
import { buttonClass } from "@/components/ui";

const DANGER_BUTTON = buttonClass("primary", "md") + " bg-danger! hover:bg-danger/90!";

function ConfirmSubmit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={DANGER_BUTTON}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {label}
    </button>
  );
}

// نافذة التأكيد المشتركة: Escape والضغط برّه بيقفلوها، والتركيز بيبدأ على "إلغاء" (الاختيار الآمن)
function ConfirmDialog({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const titleId = useId();
  const descId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="w-full max-w-sm rounded-2xl bg-h-ffffff p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-h-fef3f2 text-danger">
            <TriangleAlert className="size-6" />
          </span>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="rounded-full p-1.5 text-h-667085 hover:bg-h-f2f4f7">
            <X className="size-5" />
          </button>
        </div>
        <h2 id={titleId} className="mt-4 text-lg font-semibold">
          {title}
        </h2>
        <p id={descId} className="mt-1.5 text-[14px] leading-relaxed text-muted">
          {description}
        </p>
        <div className="mt-6 flex items-center justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={onClose} className={buttonClass("secondary", "md")}>
            إلغاء
          </button>
          {children}
        </div>
      </div>
    </div>
  );
}

// زرار حذف بيفتح موديل تأكيد قبل ما ينفذ الحذف فعلاً.
export function ConfirmDelete({
  action,
  fields,
  title,
  description,
  confirmLabel = "نعم، احذف",
  ariaLabel = "حذف",
  triggerLabel,
}: {
  action: (formData: FormData) => void | Promise<void>;
  fields: Record<string, string>;
  title: string;
  description: string;
  confirmLabel?: string;
  ariaLabel?: string;
  /** لو متحدد، الزرار بيبقى نص بدل أيقونة الحذف */
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      {triggerLabel ? (
        <button type="button" onClick={() => setOpen(true)} className={buttonClass("danger", "md")}>
          {triggerLabel}
        </button>
      ) : (
        <button type="button" aria-label={ariaLabel} onClick={() => setOpen(true)} className="text-muted hover:text-danger">
          <Trash2 size={16} />
        </button>
      )}
      {open ? (
        <ConfirmDialog title={title} description={description} onClose={close}>
          <form
            action={async (formData) => {
              try {
                await action(formData);
              } finally {
                // الإجراءات اللي بتفضل في نفس الصفحة (من غير redirect) بتقفل النافذة بعد ما تخلص
                close();
              }
            }}
          >
            {Object.entries(fields).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <ConfirmSubmit label={confirmLabel} />
          </form>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function TriggerButton({
  className,
  onOpen,
  children,
}: {
  className: string;
  onOpen: (form: HTMLFormElement | null) => void;
  children: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="button"
      disabled={pending}
      className={className}
      onClick={(event) => onOpen(event.currentTarget.form)}
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

// بديل لزرار الـ submit جوه فورم موجود (فيه حقول زي السبب أو الباسورد): الضغط بيتحقق من الحقول الأول
// وبعدين يفتح موديل التأكيد، والتأكيد بيبعت الفورم نفسه. لازم يتحط جوه <form>.
export function ConfirmButton({
  title,
  description,
  confirmLabel = "تأكيد",
  className,
  children,
}: {
  title: string;
  description: string;
  confirmLabel?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const close = () => setOpen(false);

  return (
    <>
      <TriggerButton
        className={className ?? buttonClass("danger", "md")}
        onOpen={(form) => {
          if (form && !form.reportValidity()) return;
          formRef.current = form;
          setOpen(true);
        }}
      >
        {children}
      </TriggerButton>
      {open ? (
        <ConfirmDialog title={title} description={description} onClose={close}>
          <button
            type="button"
            className={DANGER_BUTTON}
            onClick={() => {
              close();
              formRef.current?.requestSubmit();
            }}
          >
            {confirmLabel}
          </button>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

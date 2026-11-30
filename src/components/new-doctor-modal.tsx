"use client";

import { useActionState, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { UserPlus, X } from "lucide-react";
import { createDoctorQuick } from "@/app/(app)/doctors/actions";
import { Field, buttonClass, inputClass } from "@/components/ui";

export type CreatedDoctor = { id: string; name: string; clinic: string | null };

type Props = {
  onCreated?: (doctor: CreatedDoctor) => void;
  compact?: boolean;
};

// الـ modal بيتعمل بـ portal عشان ميتحطش جوه فورم تاني (الطلب الجديد فيه فورم)
export function NewDoctorModal({ onCreated, compact = false }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(createDoctorQuick, null);

  useEffect(() => {
    if (!state?.doctor) return;
    onCreated?.(state.doctor);
    setOpen(false);
    router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-0.5 text-[12px] font-semibold text-brand hover:underline"
        >
          <UserPlus size={16} />
          إضافة دكتور جديد
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={buttonClass("primary")}>
          <UserPlus size={18} />
          دكتور جديد
        </button>
      )}

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="new-doctor-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
            >
              <div className="w-full max-w-md rounded-xl bg-h-ffffff p-6 shadow-xl">
                <div className="flex items-center justify-between">
                  <h2 id="new-doctor-title" className="flex items-center gap-2 text-lg font-semibold">
                    <UserPlus size={20} className="text-brand" />
                    إضافة دكتور جديد
                  </h2>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="إغلاق"
                    className="rounded-lg p-1.5 text-muted hover:bg-page hover:text-ink"
                  >
                    <X size={20} />
                  </button>
                </div>

                <form action={formAction} className="mt-5 space-y-4">
                  <Field label="اسم الدكتور">
                    <input name="name" required placeholder="مثال: د. سارة محمود" className={inputClass} />
                  </Field>
                  <Field label="اسم العيادة">
                    <input name="clinic" placeholder="مثال: عيادة النور للأسنان" className={inputClass} />
                  </Field>
                  <Field label="رقم الموبايل">
                    <input
                      name="phone"
                      required
                      inputMode="tel"
                      dir="ltr"
                      placeholder="01xxxxxxxxx"
                      className={inputClass}
                    />
                  </Field>

                  {state?.error ? (
                    <p role="alert" className="rounded-lg border border-h-fda29b bg-h-fef3f2 px-3 py-2 text-sm text-danger">
                      {state.error}
                    </p>
                  ) : null}

                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setOpen(false)} className={buttonClass("secondary")}>
                      إلغاء
                    </button>
                    <button type="submit" disabled={pending} className={buttonClass("primary")}>
                      {pending ? "لحظة..." : "حفظ الدكتور"}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

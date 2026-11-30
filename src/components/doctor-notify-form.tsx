"use client";

import { useActionState } from "react";
import { sendDoctorMessage } from "@/app/(app)/doctors/[id]/push-actions";
import { buttonClass } from "@/components/ui";

export function DoctorNotifyForm({ doctorId }: { doctorId: string }) {
  const [state, action, pending] = useActionState(sendDoctorMessage, null);

  return (
    <form action={action} className="overflow-hidden rounded-xl border border-line">
      <input type="hidden" name="doctor_id" value={doctorId} />
      <textarea
        name="message"
        required
        maxLength={300}
        rows={2}
        dir="auto"
        placeholder="اكتب الرسالة للدكتور"
        className="w-full resize-none bg-transparent px-3 py-3 text-sm outline-none placeholder:text-h-98a2b3"
      />
      <div className="flex items-center justify-between gap-3 border-t border-line bg-h-f8f9fc px-3 py-2">
        <p className={state?.error ? "text-[13px] text-danger" : state?.ok ? "text-[13px] text-ok" : "text-[12px] text-muted"}>
          {state?.error ?? state?.ok ?? "بتوصله إشعار على الموبايل"}
        </p>
        <button type="submit" disabled={pending} className={buttonClass("primary", "sm")}>
          {pending ? "..." : "ابعت"}
        </button>
      </div>
    </form>
  );
}

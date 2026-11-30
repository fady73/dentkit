"use client";

import { useActionState, useState } from "react";
import { DateField } from "@/components/date-field";
import { FileDrop } from "@/components/file-drop";
import { ToothChart } from "@/components/tooth-chart";
import { buttonClass } from "@/components/ui";
import { SHADES } from "@/lib/domain/catalog";
import { submitDoctorOrder, type DoctorOrderState } from "@/app/d/[token]/actions";

export function DoctorNewForm({
  token,
  procedures,
}: {
  token: string;
  procedures: { code: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<DoctorOrderState, FormData>(submitDoctorOrder, null);
  const [procedure, setProcedure] = useState(procedures[0]?.code ?? "");

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="procedure_code" value={procedure} />
      {state?.error ? <p className="rounded-xl bg-h-fef3f2 px-3 py-2 text-sm text-danger">{state.error}</p> : null}

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">اسم المريض</span>
        <input name="patient_name" required className="h-11 w-full rounded-xl border border-line bg-h-ffffff px-3" />
        {state?.fieldErrors?.patient_name ? <span className="mt-1 block text-[13px] text-danger">{state.fieldErrors.patient_name}</span> : null}
      </label>

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">نوع الشغل</span>
        <select
          value={procedure}
          onChange={(event) => setProcedure(event.target.value)}
          className="h-11 w-full rounded-xl border border-line bg-h-ffffff px-3"
        >
          {procedures.map((item) => (
            <option key={item.code} value={item.code}>
              {item.name}
            </option>
          ))}
        </select>
        {state?.fieldErrors?.procedure_code ? (
          <span className="mt-1 block text-[13px] text-danger">{state.fieldErrors.procedure_code}</span>
        ) : null}
      </label>

      <div>
        <p className="mb-2 text-sm font-medium">الأسنان</p>
        <ToothChart editable />
        {state?.fieldErrors?.teeth ? <p className="mt-1 text-[13px] text-danger">{state.fieldErrors.teeth}</p> : null}
      </div>

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">اللون</span>
        <select name="shade" defaultValue="A2" className="h-11 w-full rounded-xl border border-line bg-h-ffffff px-3">
          {SHADES.map((shade) => (
            <option key={shade}>{shade}</option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">تاريخ التسليم</span>
        <DateField name="due_date" />
        {state?.fieldErrors?.due_date ? <span className="mt-1 block text-[13px] text-danger">{state.fieldErrors.due_date}</span> : null}
      </label>

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">ملاحظة</span>
        <textarea name="notes" rows={3} dir="auto" className="w-full rounded-xl border border-line bg-h-ffffff p-3" />
      </label>

      <div>
        <span className="mb-1.5 block text-sm font-medium">صور الحالة</span>
        <FileDrop
          name="files"
          multiple
          maxFiles={5}
          maxMb={5}
          title="اضغط عشان ترفع صور الحالة"
          hint="اختياري. لحد 5 صور، وكل صورة 5 ميجا."
          error={state?.fieldErrors?.files}
        />
      </div>

      <button type="submit" disabled={pending} className={buttonClass("primary")}>
        {pending ? "بيتبعت..." : "ابعت الطلب"}
      </button>
    </form>
  );
}

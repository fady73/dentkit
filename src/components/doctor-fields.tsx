import { Field, inputClass, textareaClass } from "@/components/ui";

type Values = {
  name?: string;
  clinic?: string | null;
  phone?: string;
  delivery_address?: string | null;
  note?: string | null;
};

export function DoctorFields({ values = {} }: { values?: Values }) {
  return (
    <div className="space-y-5">
      <Field label="اسم الدكتور">
        <input name="name" defaultValue={values.name ?? ""} required className={inputClass} />
      </Field>
      <Field label="اسم العيادة">
        <input name="clinic" defaultValue={values.clinic ?? ""} className={inputClass} />
      </Field>
      <Field label="الموبايل (واتساب)">
        <input
          name="phone"
          defaultValue={values.phone ?? ""}
          inputMode="tel"
          required
          className={inputClass}
          dir="ltr"
          placeholder="01012345678"
        />
      </Field>
      <Field label="عنوان التسليم">
        <input name="delivery_address" defaultValue={values.delivery_address ?? ""} className={inputClass} />
      </Field>
      <Field label="ملاحظة">
        <textarea name="note" rows={3} dir="auto" defaultValue={values.note ?? ""} className={textareaClass} />
      </Field>
    </div>
  );
}

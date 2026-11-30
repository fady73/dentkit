import { SubmitForm } from "@/components/submit-form";
import { inputClass } from "@/components/ui";
import { addWorkType, saveWorkTypes } from "@/app/(app)/settings/actions";
import { UNIT_TYPES, UNIT_TYPE_LABELS } from "@/lib/domain/pricing";
import type { WorkTypeRow } from "@/lib/types";

// أنواع الشغل (التركيبات) للمعمل: الاسم وطريقة الحساب والسعر الافتراضي والظهور.
export function WorkTypesForm({ catalog }: { catalog: WorkTypeRow[] }) {
  return (
    <div className="space-y-8 p-6">
      <div className="space-y-4">
        <p className="rounded-lg bg-h-f1f3ff/60 px-4 py-3 text-[13px] leading-relaxed text-muted">
          <b>بالسن:</b> الكمية = عدد الأسنان. <b>بالفك:</b> كل فك بيتحسب بسعره (علوي وسفلي). <b>بالحالة:</b> سعر ثابت للطلب.
          «تشمل البدائل» معناها إن أسنان الكوبري البديلة بتتحسب وحدات كمان. تغيير السعر ما بيعدّلش الطلبات المسجلة، وإخفاء النوع
          بيشيله من الطلب الجديد بس.
        </p>
        <SubmitForm action={saveWorkTypes} submitLabel="حفظ أنواع الشغل" className="space-y-3">
          <div className="hidden gap-3 px-3.5 text-[12px] font-medium text-muted md:grid md:grid-cols-12">
            <span className="md:col-span-4">الاسم</span>
            <span className="md:col-span-3">طريقة الحساب</span>
            <span className="md:col-span-2">الكوبري</span>
            <span className="md:col-span-2">السعر الافتراضي</span>
            <span className="md:col-span-1">ظاهر</span>
          </div>
          {catalog.map((item) => (
            <div
              key={item.code}
              className="grid grid-cols-1 items-center gap-3 rounded-xl border border-line bg-h-ffffff p-3.5 md:grid-cols-12"
            >
              <input name={`name_${item.code}`} defaultValue={item.name} aria-label="اسم النوع" className={`${inputClass} md:col-span-4`} />
              <select
                name={`unit_${item.code}`}
                defaultValue={item.unit_type}
                aria-label="طريقة الحساب"
                className={`${inputClass} md:col-span-3`}
              >
                {UNIT_TYPES.map((unit) => (
                  <option key={unit} value={unit}>
                    {UNIT_TYPE_LABELS[unit]}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-sm md:col-span-2">
                <input
                  type="checkbox"
                  name={`pontics_${item.code}`}
                  defaultChecked={item.include_pontics}
                  className="size-4 accent-brand"
                />
                تشمل البدائل
              </label>
              <span className="relative md:col-span-2">
                <input
                  name={`price_${item.code}`}
                  defaultValue={item.default_price}
                  inputMode="decimal"
                  dir="ltr"
                  aria-label="السعر الافتراضي"
                  className={`${inputClass} ps-12 text-start font-semibold`}
                />
                <span className="pointer-events-none absolute inset-y-0 start-3 my-auto text-[12px] font-medium text-muted">ج.م</span>
              </span>
              <label className="flex items-center gap-2 text-sm md:col-span-1">
                <input type="checkbox" name={`active_${item.code}`} defaultChecked={item.active} className="size-4 accent-brand" />
                ظاهر
              </label>
            </div>
          ))}
        </SubmitForm>
      </div>

      <div className="space-y-4 border-t border-line pt-6">
        <h3 className="font-semibold">أضف نوع شغل جديد</h3>
        <SubmitForm action={addWorkType} submitLabel="أضف النوع" className="space-y-4">
          <div className="grid gap-3 md:grid-cols-12 md:items-end">
            <label className="block md:col-span-4">
              <span className="mb-1 block text-sm font-medium">الاسم</span>
              <input name="name" required maxLength={60} className={inputClass} />
            </label>
            <label className="block md:col-span-3">
              <span className="mb-1 block text-sm font-medium">طريقة الحساب</span>
              <select name="unit_type" defaultValue="per_tooth" className={inputClass}>
                {UNIT_TYPES.map((unit) => (
                  <option key={unit} value={unit}>
                    {UNIT_TYPE_LABELS[unit]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 pb-2.5 text-sm md:col-span-2">
              <input type="checkbox" name="include_pontics" className="size-4 accent-brand" />
              تشمل البدائل
            </label>
            <label className="block md:col-span-3">
              <span className="mb-1 block text-sm font-medium">السعر الافتراضي (ج.م)</span>
              <input name="price" inputMode="decimal" dir="ltr" defaultValue="0" className={inputClass} />
            </label>
          </div>
        </SubmitForm>
      </div>
    </div>
  );
}

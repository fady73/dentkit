"use client";

import { useActionState, useState, type FormEvent } from "react";
import { CheckCircle2, CloudUpload, ExternalLink } from "lucide-react";
import { submitDoctorCase } from "@/app/send/[token]/actions";
import { CopyLinkButton } from "@/components/copy-link-button";
import { ToothChart } from "@/components/tooth-chart";
import { Field, buttonClass, inputClass, textareaClass } from "@/components/ui";
import { SHADES, isShade } from "@/lib/domain/catalog";
import { isValidIsoDate } from "@/lib/domain/dates";
import { isEgyptianMobile } from "@/lib/domain/phone";

const MAX_FILES = 10;
const MAX_FILE_BYTES = 15 * 1024 * 1024;

type CatalogOption = { code: string; name: string };

function caseErrors(input: {
  doctorName: string;
  doctorPhone: string;
  patient: string;
  procedure: string;
  teeth: string[];
  dueDate: string;
  shade: string;
  files: File[];
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.doctorName.trim().length < 2) errors.doctor_name = "اكتب اسمك.";
  if (!isEgyptianMobile(input.doctorPhone)) errors.doctor_phone = "اكتب موبايل مصري صحيح.";
  if (!input.patient.trim()) errors.patient_name = "اكتب اسم المريض.";
  if (!input.procedure) errors.procedure_code = "اختار التركيبة.";
  if (input.teeth.length === 0) errors.teeth = "اختار سنة من رسمة الأسنان.";
  if (!isValidIsoDate(input.dueDate)) errors.due_date = "اختار تاريخ التسليم.";
  if (!isShade(input.shade)) errors.shade = "اختار اللون.";
  if (input.files.length > MAX_FILES) errors.files = "أقصى حاجة 10 ملفات.";
  else if (input.files.some((file) => file.size > MAX_FILE_BYTES)) errors.files = "كل ملف لحد 15 ميجا.";
  return errors;
}

function Section({ step, title, children }: { step: string; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-h-ffffff p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex size-7 items-center justify-center rounded-full bg-brand text-[13px] font-semibold text-white">
          {step}
        </span>
        <h2 className="font-semibold">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export function DoctorCaseForm({ token, catalog }: { token: string; catalog: CatalogOption[] }) {
  const [state, formAction, pending] = useActionState(submitDoctorCase, null);
  const [checked, setChecked] = useState(false);
  const [doctorName, setDoctorName] = useState("");
  const [doctorPhone, setDoctorPhone] = useState("");
  const [patient, setPatient] = useState("");
  const [procedure, setProcedure] = useState("");
  const [teeth, setTeeth] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [shade, setShade] = useState("غير محدد");
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);

  const local = checked
    ? caseErrors({ doctorName, doctorPhone, patient, procedure, teeth, dueDate, shade, files })
    : {};
  const errors = { ...state?.fieldErrors, ...local };

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const next = caseErrors({ doctorName, doctorPhone, patient, procedure, teeth, dueDate, shade, files });
    if (Object.keys(next).length) {
      event.preventDefault();
      setChecked(true);
    }
  }

  if (state?.ok && state.code) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-h-ffffff px-6 py-12 text-center shadow-sm">
        <span className="flex size-16 items-center justify-center rounded-full bg-h-ecfdf3 text-ok">
          <CheckCircle2 size={34} />
        </span>
        <h2 className="text-2xl font-semibold">الحالة وصلت المعمل</h2>
        <p className="text-muted">
          رقم الطلب <span className="font-semibold text-ink" dir="ltr">{state.code}</span>
        </p>
        {state.ok?.includes("بس") ? <p className="max-w-sm text-sm leading-6 text-muted">{state.ok}</p> : null}
        {state.trackUrl ? (
          <div className="mt-2 flex w-full max-w-md flex-col gap-3 rounded-2xl bg-h-eef6f5 p-4 text-start">
            <p className="font-semibold">تابع الحالة من هنا</p>
            <p className="text-[13px] leading-6 text-muted">احفظ الرابط. تشوف منه الحالة وصلت لفين من غير ما تكلم المعمل.</p>
            <input readOnly value={state.trackUrl} dir="ltr" className={inputClass} />
            <div className="flex flex-col gap-2 sm:flex-row">
              <CopyLinkButton url={state.trackUrl} />
              <a href={state.trackUrl} className={buttonClass("primary")}>
                <ExternalLink size={16} />
                افتح التتبع
              </a>
            </div>
          </div>
        ) : null}
        <a href={`/send/${token}`} className={buttonClass("secondary")}>
          ابعت حالة تانية
        </a>
      </div>
    );
  }

  return (
    <form action={formAction} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      {state?.error ? (
        <p role="alert" className="rounded-xl border border-h-fda29b bg-h-fef3f2 px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      ) : null}
      {checked && Object.keys(errors).length ? (
        <p role="alert" className="rounded-xl border border-h-fda29b bg-h-fef3f2 px-3 py-2 text-sm text-danger">
          كمّل البيانات المطلوبة قبل الإرسال.
        </p>
      ) : null}

      <Section step="1" title="بياناتك">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="اسمك" error={errors.doctor_name}>
            <input
              name="doctor_name"
              value={doctorName}
              onChange={(event) => setDoctorName(event.target.value)}
              className={inputClass}
              placeholder="د. أحمد"
              autoComplete="name"
            />
          </Field>
          <Field label="موبايلك" error={errors.doctor_phone} hint="لو المعمل مش مسجلك، هنتسجل باسمك أول ما تبعت">
            <input
              name="doctor_phone"
              value={doctorPhone}
              onChange={(event) => setDoctorPhone(event.target.value)}
              className={inputClass}
              inputMode="tel"
              dir="ltr"
              placeholder="01012345678"
              autoComplete="tel"
            />
          </Field>
        </div>
      </Section>

      <Section step="2" title="الحالة">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="اسم المريض" error={errors.patient_name}>
            <input
              name="patient_name"
              value={patient}
              onChange={(event) => setPatient(event.target.value)}
              className={inputClass}
              placeholder="اسم المريض"
            />
          </Field>
          <Field label="التركيبة" error={errors.procedure_code}>
            <select
              name="procedure_code"
              value={procedure}
              onChange={(event) => setProcedure(event.target.value)}
              className={inputClass}
            >
              <option value="">اختار التركيبة</option>
              {catalog.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Section>

      <Section step="3" title="الأسنان">
        <ToothChart editable onChange={setTeeth} />
        {errors.teeth ? <p className="mt-2 text-[13px] text-danger">{errors.teeth}</p> : null}
      </Section>

      <Section step="4" title="التسليم">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="تاريخ التسليم" error={errors.due_date}>
            <input
              type="date"
              name="due_date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="اللون" error={errors.shade}>
            <select name="shade" value={shade} onChange={(event) => setShade(event.target.value)} className={inputClass}>
              {SHADES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="mt-4">
          <Field label="ملاحظات" hint="اختياري">
            <textarea name="notes" rows={3} dir="auto" className={textareaClass} placeholder="أي تفصيلة المعمل محتاج يعرفها" />
          </Field>
        </div>
      </Section>

      <Section step="5" title="الملفات">
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-brand/40 bg-h-eef6f5 p-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-white">
            <CloudUpload size={22} />
          </span>
          <span className="min-w-0">
            <span className="block font-semibold">صور أو ملف المسح</span>
            <span className="mt-0.5 block truncate text-[13px] text-muted" dir={fileNames.length ? "ltr" : undefined}>
              {fileNames.length ? fileNames.join("، ") : "اختياري. صور أو PDF أو STL، لحد 15 ميجا."}
            </span>
          </span>
          <input
            type="file"
            name="files"
            multiple
            accept="image/*,.pdf,.stl,.ply,.obj,.zip"
            className="sr-only"
            onChange={(event) => {
              const next = Array.from(event.target.files ?? []);
              setFiles(next);
              setFileNames(next.map((file) => file.name));
            }}
          />
        </label>
        {errors.files ? <p className="mt-2 text-[13px] text-danger">{errors.files}</p> : null}
      </Section>

      <button type="submit" disabled={pending} className={`${buttonClass("primary")} w-full`}>
        {pending ? "جاري الإرسال..." : "ابعت الحالة للمعمل"}
      </button>
    </form>
  );
}

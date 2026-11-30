"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import clsx from "clsx";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { Check, ChevronDown, FileUp, Loader2, Lock, Send, X } from "lucide-react";
import { FileDrop } from "@/components/file-drop";
import { ToothChart } from "@/components/tooth-chart";
import { MyRequests } from "@/components/lab-page/my-requests";
import { RequestSuccess, type RequestDone } from "@/components/lab-page/request-success";
import { addSavedRequest, myRequestsKey, parseSavedRequests, submitTrackLink } from "@/lib/request-tracking";
import { SHADES, SHADE_INFO } from "@/lib/domain/catalog";
import { addDays, cairoToday, formatDateAr } from "@/lib/domain/dates";
import { LAB_PAGE_THEMES, validateRequest, type PublicLabPage, type RequestInput } from "@/lib/lab-page";
import {
  REQUEST_BUCKET,
  REQUEST_MAX_PHOTOS,
  SCAN_FILE_ACCEPT,
  fileExtension,
  requestFileError,
  requestMimeFor,
} from "@/lib/request-files";
import { finalizeLabPageRequest, submitLabPageRequest } from "@/app/l/[slug]/actions";

type Props = {
  page: PublicLabPage;
  siteKey?: string | null;
  /** معاينة (صاحب المعمل): الإرسال متقفل */
  preview?: boolean;
};

const REMEMBER_KEY = "dentkit-lp-doctor";

const EMPTY: RequestInput = {
  doctorName: "",
  doctorPhone: "",
  clinic: "",
  patientName: "",
  patientAge: "",
  services: [],
  teeth: [],
  shade: "",
  dueDate: "",
  notes: "",
  answers: {},
};

const inputClass =
  "h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-[15px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[var(--lp-accent)] focus:ring-4 focus:ring-[var(--lp-ring)] aria-[invalid=true]:border-red-400";

function Field({
  label,
  optional,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-error={error ? "true" : undefined}>
      <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline gap-2 text-[14px] font-semibold text-slate-800">
        {label}
        {optional ? <span className="text-[12px] font-normal text-slate-400">اختياري</span> : null}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-1.5 text-[13px] text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[12px] text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

function Step({ index, title, children }: { index: number; title: string; children: React.ReactNode }) {
  return (
    <fieldset className="border-t border-slate-100 pt-6 first:border-t-0 first:pt-0">
      <legend className="mb-4 flex items-center gap-2.5 text-[16px] font-bold text-slate-900">
        <span className="flex size-7 items-center justify-center rounded-full bg-[var(--lp-accent)] text-[13px] text-white">
          {index}
        </span>
        {title}
      </legend>
      <div className="flex flex-col gap-4">{children}</div>
    </fieldset>
  );
}

function Chip({
  selected,
  onClick,
  children,
  disabled,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[14px] font-medium transition active:scale-[0.97]",
        selected
          ? "border-[var(--lp-accent)] bg-[var(--lp-accent)] text-white shadow-md shadow-[var(--lp-ring)]"
          : "border-slate-200 bg-white text-slate-700 hover:border-[var(--lp-border)] hover:bg-[var(--lp-soft)]",
        disabled && "opacity-40",
      )}
    >
      {selected ? <Check size={15} /> : null}
      {children}
    </button>
  );
}

declare global {
  interface Window {
    turnstile?: { reset: (widget?: string) => void };
  }
}

export function LabRequestForm({ page, siteKey, preview = false }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const teethRef = useRef<HTMLDivElement>(null);
  const teethButtonRef = useRef<HTMLButtonElement>(null);
  const startedAt = useRef<number>(0);
  const [values, setValues] = useState<RequestInput>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [stage, setStage] = useState<"idle" | "sending" | "uploading">("idle");
  const [done, setDone] = useState<RequestDone | null>(null);
  const [teethOpen, setTeethOpen] = useState(false);
  const [scan, setScan] = useState<File | null>(null);
  const [formKey, setFormKey] = useState(0);
  const accent = LAB_PAGE_THEMES[page.theme].accent;

  useEffect(() => {
    startedAt.current = Date.now();
    try {
      const saved = JSON.parse(localStorage.getItem(REMEMBER_KEY) ?? "null") as Partial<RequestInput> | null;
      if (saved) {
        // بيانات الدكتور من آخر طلب: بتتقري بعد الـ hydration عشان السيرفر ما يعرفهاش
        setValues((current) => ({
          ...current,
          doctorName: typeof saved.doctorName === "string" ? saved.doctorName : "",
          doctorPhone: typeof saved.doctorPhone === "string" ? saved.doctorPhone : "",
          clinic: typeof saved.clinic === "string" ? saved.clinic : "",
        }));
      }
    } catch {
      // التخزين المحلي مقفول: عادي
    }
  }, []);

  function set<K extends keyof RequestInput>(key: K, value: RequestInput[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      const mapped = { doctorName: "doctor_name", doctorPhone: "doctor_phone", clinic: "clinic_name", patientName: "patient_name", patientAge: "patient_age", dueDate: "due_date" }[key as string] ?? key;
      if (!current[mapped]) return current;
      const next = { ...current };
      delete next[mapped];
      return next;
    });
  }

  function setAnswer(id: string, value: string) {
    setValues((current) => ({ ...current, answers: { ...current.answers, [id]: value } }));
    setErrors((current) => {
      if (!current[`field_${id}`]) return current;
      const next = { ...current };
      delete next[`field_${id}`];
      return next;
    });
  }

  function toggleService(id: string) {
    set("services", values.services.includes(id) ? values.services.filter((item) => item !== id) : [...values.services, id]);
  }

  function showErrors(next: Record<string, string>) {
    setErrors(next);
    // الأسنان إجبارية: نفتح المجسم عشان الدكتور يشوف يختار منين
    if (next.teeth) setTeethOpen(true);
    requestAnimationFrame(() => {
      const first = formRef.current?.querySelector("[data-error='true']");
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (first && first === teethRef.current) teethButtonRef.current?.focus({ preventScroll: true });
    });
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview || stage !== "idle") return;
    setFormError(null);

    const today = cairoToday();
    const local = validateRequest(values, page, today);
    const form = event.currentTarget;
    const photoInput = form.elements.namedItem("photos") as HTMLInputElement | null;
    const photos = page.form.photos && photoInput?.files ? Array.from(photoInput.files) : [];
    const files = [...photos, ...(scan ? [scan] : [])];
    const scanProblem = scan ? requestFileError({ name: scan.name, size: scan.size }) : null;
    if (!local.ok || scanProblem) {
      showErrors({ ...(local.ok ? {} : local.fieldErrors), ...(scanProblem ? { files: scanProblem } : {}) });
      setFormError("راجع الخانات المعلّمة باللون الأحمر.");
      return;
    }

    const website = (form.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    const captcha = (form.elements.namedItem("cf-turnstile-response") as HTMLInputElement | null)?.value ?? "";

    setStage("sending");
    try {
      const result = await submitLabPageRequest({
        slug: page.slug,
        request: values,
        files: files.map((file) => ({ name: file.name, size: file.size })),
        elapsedMs: Date.now() - startedAt.current,
        website,
        captcha,
      });

      if (!result.ok) {
        if (result.fieldErrors) showErrors(result.fieldErrors);
        setFormError(result.error ?? "ما قدرناش نبعت الطلب. جرّب تاني.");
        window.turnstile?.reset();
        return;
      }

      try {
        localStorage.setItem(
          REMEMBER_KEY,
          JSON.stringify({ doctorName: values.doctorName, doctorPhone: values.doctorPhone, clinic: values.clinic }),
        );
      } catch {
        // مش مهم
      }

      let warning: string | null = null;
      const uploads = result.uploads ?? [];
      if (files.length && result.requestId && result.finalizeToken) {
        setStage("uploading");
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        const paths: string[] = [];
        const names: string[] = [];
        if (url && key) {
          const supabase = createSupabaseClient(url, key, { auth: { persistSession: false } });
          for (const upload of uploads) {
            const file = files[upload.index];
            if (!file) continue;
            // الـ mime من الامتداد: ويندوز بيبعت STL بنوع غريب والبكت بيرفضه
            const { error } = await supabase.storage.from(REQUEST_BUCKET).uploadToSignedUrl(upload.path, upload.token, file, {
              contentType: requestMimeFor(fileExtension(file.name) ?? ""),
            });
            if (error) {
              console.error("[lab-page] upload failed", file.name, error.message);
              continue;
            }
            paths.push(upload.path);
            names.push(file.name);
          }
        } else {
          console.error("[lab-page] upload skipped: supabase env مش موجود");
        }
        const finalized = paths.length
          ? await finalizeLabPageRequest({ requestId: result.requestId, finalizeToken: result.finalizeToken, paths, names })
          : { ok: false, saved: 0, rejected: 0 };
        if (!finalized.ok) console.error("[lab-page] finalize failed", finalized);
        if (finalized.saved < files.length) {
          warning =
            finalized.saved === 0
              ? "الطلب وصل، بس الملفات ما اترفعتش. ابعتها للمعمل على الواتساب."
              : `الطلب وصل، بس ${files.length - finalized.saved} من الملفات ما اترفعش. ابعته للمعمل على الواتساب.`;
        }
      }

      const trackToken = result.trackToken ?? null;
      const order = result.order ?? null;
      if (trackToken) {
        try {
          const key = myRequestsKey(page.slug);
          const services = page.services.filter((service) => values.services.includes(service.id)).map((service) => service.name);
          const saved = addSavedRequest(parseSavedRequests(localStorage.getItem(key)), {
            token: trackToken,
            orderToken: order?.trackToken ?? null,
            orderNumber: order?.number ?? null,
            at: new Date().toISOString(),
            services,
          });
          localStorage.setItem(key, JSON.stringify(saved));
        } catch {
          // التخزين المحلي مقفول: اللينك لسه ظاهر قدامه
        }
      }
      const link = submitTrackLink(window.location.origin, page.slug, { requestToken: trackToken, orderToken: order?.trackToken });
      setDone({
        orderNumber: order?.number ?? null,
        pending: !order,
        warning,
        trackUrl: link?.url ?? null,
        trackPath: link?.path ?? null,
      });
      formRef.current?.closest("section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      console.error("[lab-page] submit failed", error);
      setFormError("حصلت مشكلة في الاتصال. اتأكد من النت وجرّب تاني.");
    } finally {
      setStage("idle");
    }
  }

  function startOver() {
    setDone(null);
    setErrors({});
    setFormError(null);
    setScan(null);
    setTeethOpen(false);
    setValues((current) => ({ ...EMPTY, doctorName: current.doctorName, doctorPhone: current.doctorPhone, clinic: current.clinic }));
    setFormKey((key) => key + 1);
    startedAt.current = Date.now();
  }

  if (done) {
    return (
      <RequestSuccess page={page} done={done} doctorName={values.doctorName} doctorPhone={values.doctorPhone} onAgain={startOver} />
    );
  }

  const today = cairoToday();
  const quickDates = [
    { label: "بعد 3 أيام", value: addDays(today, 3) },
    { label: "بعد أسبوع", value: addDays(today, 7) },
    { label: "بعد أسبوعين", value: addDays(today, 14) },
  ];
  const selectedServices = page.services.filter((service) => values.services.includes(service.id));
  const busy = stage !== "idle";
  let step = 0;

  return (
    <form key={formKey} ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      {/* honeypot: مخفي عن البني آدمين */}
      <div aria-hidden className="sr-only">
        <label>
          الموقع
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      {preview ? null : <MyRequests slug={page.slug} refreshKey={formKey} />}

      <Step index={++step} title="بياناتك">
        <div className="grid gap-4 @lg:grid-cols-2">
          <Field label="اسم الدكتور" htmlFor="lp-doctor" error={errors.doctor_name}>
            <input
              id="lp-doctor"
              className={inputClass}
              value={values.doctorName}
              onChange={(event) => set("doctorName", event.target.value)}
              placeholder="د. أحمد محمد"
              autoComplete="name"
              maxLength={80}
              aria-invalid={Boolean(errors.doctor_name)}
            />
          </Field>
          <Field label="رقم الموبايل" htmlFor="lp-phone" error={errors.doctor_phone} hint="هنكلّمك عليه نأكد الطلب.">
            <input
              id="lp-phone"
              className={clsx(inputClass, "text-start")}
              dir="ltr"
              inputMode="tel"
              autoComplete="tel"
              value={values.doctorPhone}
              onChange={(event) => set("doctorPhone", event.target.value)}
              placeholder="01xxxxxxxxx"
              maxLength={20}
              aria-invalid={Boolean(errors.doctor_phone)}
            />
          </Field>
        </div>
        <Field label="اسم العيادة" optional htmlFor="lp-clinic" error={errors.clinic_name}>
          <input
            id="lp-clinic"
            className={inputClass}
            value={values.clinic}
            onChange={(event) => set("clinic", event.target.value)}
            placeholder="عيادة الابتسامة"
            maxLength={80}
          />
        </Field>
      </Step>

      <Step index={++step} title="المطلوب">
        <div data-error={errors.services ? "true" : undefined}>
          <p className="mb-2 text-[14px] font-semibold text-slate-800">اختار الخدمة (أو أكتر)</p>
          <div className="flex flex-wrap gap-2">
            {page.services.map((service) => (
              <Chip key={service.id} selected={values.services.includes(service.id)} onClick={() => toggleService(service.id)}>
                {service.name}
              </Chip>
            ))}
          </div>
          {errors.services ? <p role="alert" className="mt-1.5 text-[13px] text-red-600">{errors.services}</p> : null}
        </div>

        <div className={clsx("grid gap-4", page.form.patient && "@lg:grid-cols-[1fr_8rem]")}>
            <Field label="اسم المريض" htmlFor="lp-patient" error={errors.patient_name}>
              <input
                id="lp-patient"
                className={inputClass}
                value={values.patientName}
                onChange={(event) => set("patientName", event.target.value)}
                maxLength={80}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.patient_name)}
              />
            </Field>
          {page.form.patient ? (
            <Field label="السن" optional htmlFor="lp-age" error={errors.patient_age}>
              <input
                id="lp-age"
                className={inputClass}
                inputMode="numeric"
                value={values.patientAge}
                onChange={(event) => set("patientAge", event.target.value)}
                maxLength={3}
                aria-invalid={Boolean(errors.patient_age)}
              />
            </Field>
          ) : null}
        </div>

        <div
          ref={teethRef}
          data-error={errors.teeth ? "true" : undefined}
          className={clsx(
            "rounded-2xl border",
            errors.teeth ? "border-red-400 bg-red-50/50 ring-4 ring-red-100" : "border-slate-200 bg-slate-50/60",
          )}
        >
          <button
            ref={teethButtonRef}
            type="button"
            onClick={() => setTeethOpen((open) => !open)}
            aria-expanded={teethOpen}
            aria-invalid={Boolean(errors.teeth)}
            aria-describedby={errors.teeth ? "lp-teeth-error" : undefined}
            className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-start outline-none focus-visible:ring-4 focus-visible:ring-[var(--lp-ring)]"
          >
            <span>
              <span className="block text-[14px] font-semibold text-slate-800">
                الأسنان <span className="text-[12px] font-bold text-red-600">مطلوب *</span>
              </span>
              <span
                className={clsx("mt-0.5 block text-[13px]", errors.teeth ? "text-red-600" : "text-slate-500")}
                dir={values.teeth.length ? "ltr" : undefined}
              >
                {values.teeth.length ? values.teeth.join(" · ") : "دوس هنا واختار السنة (أو الأسنان) على المجسم"}
              </span>
            </span>
            <ChevronDown size={20} className={clsx("shrink-0 text-slate-400 transition", teethOpen && "rotate-180")} />
          </button>
          {teethOpen ? (
            <div
              className="fixed inset-0 z-50 flex items-end bg-slate-950/40 p-0 @lg:static @lg:block @lg:bg-transparent"
              role="dialog"
              aria-label="اختيار الأسنان"
            >
              <div className="max-h-[calc(100dvh-0.75rem)] w-full overflow-y-auto rounded-t-[1.75rem] bg-white p-4 pb-5 shadow-2xl @lg:max-h-none @lg:rounded-none @lg:border-t @lg:border-slate-200 @lg:p-3 @lg:shadow-none">
                <div className="mb-3 flex items-center justify-between gap-3 @lg:hidden">
                  <div>
                    <p className="text-[15px] font-bold text-slate-900">اختار الأسنان المطلوبة</p>
                    <p className="mt-0.5 text-[12px] text-slate-500">اضغط على السن ثم اضغط تم</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTeethOpen(false)}
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600"
                    aria-label="إغلاق اختيار الأسنان"
                  >
                    <X size={19} />
                  </button>
                </div>
                <ToothChart editable name="lp-teeth" value={values.teeth} onChange={(teeth) => set("teeth", teeth)} selectedFill={accent} />
                <button
                  type="button"
                  onClick={() => setTeethOpen(false)}
                  className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--lp-accent)] text-[15px] font-bold text-white shadow-lg shadow-[var(--lp-ring)] @lg:hidden"
                >
                  <Check size={18} />
                  تم {values.teeth.length ? `(${values.teeth.length})` : ""}
                </button>
              </div>
            </div>
          ) : null}
          {errors.teeth ? (
            <p id="lp-teeth-error" role="alert" className="px-4 pb-3 pt-1 text-[13px] font-semibold text-red-600">
              {errors.teeth}
            </p>
          ) : null}
        </div>

        {page.form.shade ? (
          <div data-error={errors.shade ? "true" : undefined}>
            <p className="mb-2 text-[14px] font-semibold text-slate-800">
              اللون <span className="text-[12px] font-normal text-slate-400">اختياري</span>
            </p>
            <div className="grid grid-cols-5 gap-2 @md:grid-cols-9">
              {SHADES.map((shade) => {
                const selected = (values.shade || "غير محدد") === shade;
                const info = SHADE_INFO[shade];
                return (
                  <button
                    key={shade}
                    type="button"
                    aria-pressed={selected}
                    title={info?.group}
                    onClick={() => set("shade", shade === "غير محدد" ? "" : shade)}
                    className={clsx(
                      "flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[12px] font-semibold transition",
                      selected ? "border-[var(--lp-accent)] bg-[var(--lp-soft)] text-[var(--lp-accent)] ring-2 ring-[var(--lp-ring)]" : "border-slate-200 bg-white text-slate-600",
                    )}
                  >
                    <span
                      className="size-6 rounded-full ring-1 ring-black/10"
                      style={{ background: info?.color ?? "repeating-linear-gradient(45deg,#f1f5f9 0 4px,#e2e8f0 4px 8px)" }}
                    />
                    <span dir="ltr" className="whitespace-nowrap">{shade === "غير محدد" ? "مش محدد" : shade}</span>
                  </button>
                );
              })}
            </div>
            {errors.shade ? <p role="alert" className="mt-1.5 text-[13px] text-red-600">{errors.shade}</p> : null}
          </div>
        ) : null}

        {page.form.dueDate ? (
          <Field label="ميعاد التسليم المفضّل" optional htmlFor="lp-due" error={errors.due_date} hint={values.dueDate ? formatDateAr(values.dueDate) : "المعمل هيأكد الميعاد معاك."}>
            <div className="flex flex-wrap items-center gap-2">
              {quickDates.map((option) => (
                <Chip key={option.value} selected={values.dueDate === option.value} onClick={() => set("dueDate", values.dueDate === option.value ? "" : option.value)}>
                  {option.label}
                </Chip>
              ))}
              <input
                id="lp-due"
                type="date"
                min={today}
                max={addDays(today, 365)}
                value={values.dueDate}
                onChange={(event) => set("dueDate", event.target.value)}
                className={clsx(inputClass, "h-11 w-auto min-w-40 flex-1")}
                aria-invalid={Boolean(errors.due_date)}
              />
            </div>
          </Field>
        ) : null}
      </Step>

      {page.fields.length ? (
        <Step index={++step} title="أسئلة من المعمل">
          {page.fields.map((field) =>
            field.type === "choice" ? (
              <div key={field.id} data-error={errors[`field_${field.id}`] ? "true" : undefined}>
                <p className="mb-2 flex items-baseline gap-2 text-[14px] font-semibold text-slate-800">
                  {field.label}
                  {field.required ? null : <span className="text-[12px] font-normal text-slate-400">اختياري</span>}
                </p>
                <div className="flex flex-wrap gap-2">
                  {field.options.map((option) => (
                    <Chip
                      key={option}
                      selected={values.answers[field.id] === option}
                      onClick={() => setAnswer(field.id, values.answers[field.id] === option ? "" : option)}
                    >
                      {option}
                    </Chip>
                  ))}
                </div>
                {errors[`field_${field.id}`] ? (
                  <p role="alert" className="mt-1.5 text-[13px] text-red-600">{errors[`field_${field.id}`]}</p>
                ) : null}
              </div>
            ) : (
              <Field key={field.id} label={field.label} optional={!field.required} htmlFor={`lp-f-${field.id}`} error={errors[`field_${field.id}`]}>
                <input
                  id={`lp-f-${field.id}`}
                  className={inputClass}
                  value={values.answers[field.id] ?? ""}
                  onChange={(event) => setAnswer(field.id, event.target.value)}
                  maxLength={300}
                  aria-invalid={Boolean(errors[`field_${field.id}`])}
                />
              </Field>
            ),
          )}
        </Step>
      ) : null}

      <Step index={++step} title="تفاصيل إضافية">
        {page.form.photos ? (
          <div data-error={errors.files ? "true" : undefined} className="flex flex-col gap-3">
            <FileDrop
              name="photos"
              title="صور الحالة"
              hint={`اختياري · لحد ${REQUEST_MAX_PHOTOS} صور، بتتصغّر تلقائي قبل الرفع`}
              multiple
              maxFiles={REQUEST_MAX_PHOTOS}
              maxMb={5}
              maxTotalMb={20}
            />
            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 transition hover:border-[var(--lp-border)]">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--lp-soft)] text-[var(--lp-accent)]">
                <FileUp size={19} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold text-slate-800">{scan ? scan.name : "ملف سكان أو PDF"}</span>
                <span className="block text-[12px] text-slate-500">اختياري · STL أو PDF لحد 20 ميجا</span>
              </span>
              {scan ? (
                <button
                  type="button"
                  onClick={(event) => {
                    event.preventDefault();
                    setScan(null);
                  }}
                  className="rounded-lg px-2 py-1 text-[13px] text-slate-500 hover:bg-slate-100"
                >
                  شيل
                </button>
              ) : null}
              <input
                type="file"
                accept={SCAN_FILE_ACCEPT}
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  event.target.value = "";
                  if (!file) return;
                  const problem = requestFileError({ name: file.name, size: file.size });
                  setErrors((current) => {
                    const next = { ...current };
                    if (problem) next.files = problem;
                    else delete next.files;
                    return next;
                  });
                  if (!problem) setScan(file);
                }}
              />
            </label>
            {errors.files ? <p role="alert" className="text-[13px] text-red-600">{errors.files}</p> : null}
          </div>
        ) : null}
        <Field label="ملاحظات للمعمل" optional htmlFor="lp-notes" error={errors.notes}>
          <textarea
            id="lp-notes"
            rows={3}
            value={values.notes}
            onChange={(event) => set("notes", event.target.value)}
            maxLength={1000}
            placeholder="أي تفاصيل تهم المعمل: نوع الخامة، شكل الحافة، ميعاد بروفة…"
            className={clsx(inputClass, "h-auto py-3 leading-7")}
          />
        </Field>
      </Step>

      {siteKey && !preview ? (
        <>
          <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
          <div className="cf-turnstile" data-sitekey={siteKey} data-theme="light" data-language="ar" />
        </>
      ) : null}

      <div className="flex flex-col gap-2">
        {formError ? (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-[14px] text-red-700 ring-1 ring-red-200">
            {formError}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy || preview}
          className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--lp-accent)] text-[16px] font-bold text-white shadow-lg shadow-[var(--lp-ring)] transition hover:bg-[var(--lp-accent-hover)] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70"
        >
          {preview ? (
            <>
              <Lock size={18} />
              معاينة · الإرسال متقفل هنا
            </>
          ) : busy ? (
            <>
              <Loader2 size={20} className="animate-spin" />
              {stage === "uploading" ? "بنرفع الملفات…" : "بنبعت الطلب…"}
            </>
          ) : (
            <>
              <Send size={18} />
              ابعت الطلب
              {selectedServices.length ? <span className="text-white/80">({selectedServices.length})</span> : null}
            </>
          )}
        </button>
        <p className="text-center text-[12px] leading-5 text-slate-500">
          بياناتك بتوصل لـ {page.name} بس. الطلب بينزل في شغل المعمل على طول.
        </p>
      </div>
    </form>
  );
}

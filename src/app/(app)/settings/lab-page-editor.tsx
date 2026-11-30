"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  Eye,
  ImagePlus,
  ListChecks,
  Loader2,
  MessageSquareText,
  Palette,
  Phone,
  Plus,
  RotateCcw,
  Store,
  Trash2,
  X,
} from "lucide-react";
import { buttonClass, Field, inputClass, textareaClass } from "@/components/ui";
import { LabPageView } from "@/components/lab-page/lab-page-view";
import { LabRequestForm } from "@/components/lab-page/request-form";
import { shrinkImage } from "@/lib/image-shrink";
import {
  DAY_NAMES,
  FORM_OPTION_LABELS,
  LAB_PAGE_THEMES,
  MAX_FIELDS,
  MAX_FIELD_OPTIONS,
  MAX_SERVICES,
  PAGE_TEXT_LIMITS,
  THEME_KEYS,
  defaultServices,
  newId,
  normalizeSlugInput,
  settingsToPublicPage,
  slugError,
  type LabPageField,
  type LabPageForm,
  type LabPageService,
  type LabPageSettings,
} from "@/lib/lab-page";
import { checkSlugAvailable, removeLabLogo, saveLabPage, uploadLabLogo } from "./lab-page-actions";

type Props = {
  initial: LabPageSettings;
  initialLogoUrl: string | null;
  saved: boolean;
  appUrl: string;
  lab: { name: string; city: string | null; governorate: string | null };
};

function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label className={disabled ? "flex cursor-not-allowed items-start justify-between gap-4 opacity-70" : "flex cursor-pointer items-start justify-between gap-4"}>
      <span className="min-w-0">
        <span className="block font-medium text-ink">{label}</span>
        {hint ? <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">{hint}</span> : null}
      </span>
      <span className="relative mt-0.5 inline-flex h-6 w-11 shrink-0">
        <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
        <span className="absolute inset-0 rounded-full bg-h-dbe2f9 transition-colors peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40" />
        <span className="absolute start-0.5 top-0.5 size-5 rounded-full bg-h-ffffff shadow transition-all peer-checked:start-[22px]" />
      </span>
    </label>
  );
}

function Section({
  icon: Icon,
  title,
  description,
  children,
  id,
}: {
  icon: React.ComponentType<{ size?: number }>;
  title: string;
  description?: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="rounded-xl border border-line bg-h-ffffff">
      <header className="flex items-start gap-3 border-b border-line px-5 py-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-h-eef6f5 text-brand">
          <Icon size={18} />
        </span>
        <div>
          <h3 className="font-semibold text-ink">{title}</h3>
          {description ? <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{description}</p> : null}
        </div>
      </header>
      <div className="flex flex-col gap-4 p-5">{children}</div>
    </section>
  );
}

function Counter({ value, max }: { value: string; max: number }) {
  return (
    <span className={clsx("text-[12px] tabular-nums", value.length > max ? "text-danger" : "text-muted")}>
      {value.length}/{max}
    </span>
  );
}

function ErrorText({ children }: { children?: string }) {
  return children ? <p className="text-[13px] text-danger">{children}</p> : null;
}

function PhonePreview({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[390px] rounded-[2.6rem] bg-slate-900 p-2.5 shadow-2xl">
      <div className="relative h-[720px] overflow-y-auto overflow-x-hidden rounded-[2.1rem] bg-white [scrollbar-width:thin]">
        {children}
      </div>
    </div>
  );
}

export function LabPageEditor({ initial, initialLogoUrl, saved: initiallySaved, appUrl, lab }: Props) {
  const router = useRouter();
  const [state, setState] = useState<LabPageSettings>(initial);
  const [snapshot, setSnapshot] = useState(() => JSON.stringify(initial));
  const [isSaved, setIsSaved] = useState(initiallySaved);
  const [logoUrl, setLogoUrl] = useState<string | null>(initialLogoUrl);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [slugStatus, setSlugStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [saving, startSaving] = useTransition();
  const logoInput = useRef<HTMLInputElement>(null);

  const dirty = JSON.stringify(state) !== snapshot;
  const page = useMemo(() => settingsToPublicPage(state, lab, logoUrl), [state, lab, logoUrl]);
  const link = `${appUrl}/l/${state.slug}`;

  function update<K extends keyof LabPageSettings>(key: K, value: LabPageSettings[K]) {
    setState((current) => ({ ...current, [key]: value }));
    setMessage(null);
    if (errors[key as string]) {
      setErrors((current) => {
        const next = { ...current };
        delete next[key as string];
        return next;
      });
    }
  }

  function updateService(id: string, patch: Partial<LabPageService>) {
    update(
      "services",
      state.services.map((service) => (service.id === id ? { ...service, ...patch } : service)),
    );
  }

  function moveService(index: number, delta: number) {
    const next = [...state.services];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    update("services", next);
  }

  function updateField(id: string, patch: Partial<LabPageField>) {
    update(
      "fields",
      state.fields.map((field) => (field.id === id ? { ...field, ...patch } : field)),
    );
  }

  function save() {
    setMessage(null);
    startSaving(async () => {
      const result = await saveLabPage(state);
      if (!result.ok) {
        setErrors(result.errors ?? {});
        setMessage({ tone: "danger", text: result.error ?? "ما قدرناش نحفظ." });
        requestAnimationFrame(() => document.querySelector("[data-lp-error='true']")?.scrollIntoView({ behavior: "smooth", block: "center" }));
        return;
      }
      const next = { ...state, slug: result.slug ?? state.slug };
      setState(next);
      setSnapshot(JSON.stringify(next));
      setIsSaved(true);
      setErrors({});
      setMessage({
        tone: "ok",
        text: next.isPublished ? "اتحفظ. الصفحة منشورة والدكاترة يقدروا يفتحوها." : "اتحفظ. الصفحة لسه مش منشورة.",
      });
      router.refresh();
    });
  }

  async function onLogo(file: File | undefined) {
    if (!file) return;
    setLogoBusy(true);
    setMessage(null);
    try {
      const shrunk = await shrinkImage(file);
      const data = new FormData();
      data.set("logo", shrunk);
      const result = await uploadLabLogo(data);
      if (!result.ok || !result.path) {
        setMessage({ tone: "danger", text: result.error ?? "ما قدرناش نرفع اللوجو." });
        return;
      }
      setState((current) => ({ ...current, logoPath: result.path ?? null }));
      if (isSaved) setSnapshot((current) => JSON.stringify({ ...JSON.parse(current), logoPath: result.path }));
      setLogoUrl(result.url ?? null);
    } catch (error) {
      console.error("[lab-page] logo", error);
      setMessage({ tone: "danger", text: "ما قدرناش نرفع اللوجو. جرّب صورة تانية." });
    } finally {
      setLogoBusy(false);
    }
  }

  async function onRemoveLogo() {
    setLogoBusy(true);
    const result = await removeLabLogo();
    setLogoBusy(false);
    if (result.error) {
      setMessage({ tone: "danger", text: result.error });
      return;
    }
    setState((current) => ({ ...current, logoPath: null }));
    if (isSaved) setSnapshot((current) => JSON.stringify({ ...JSON.parse(current), logoPath: null }));
    setLogoUrl(null);
  }

  const preview = (
    <LabPageView mode="frame" page={page} form={<LabRequestForm page={page} preview />} />
  );

  return (
    <div className="grid gap-6 p-4 sm:p-6 2xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="flex min-w-0 flex-col gap-5">
        {/* ===== النشر والرابط ===== */}
        <div
          className={clsx(
            "rounded-xl border p-5",
            state.isPublished && isSaved && !dirty ? "border-h-abefc6 bg-h-ecfdf3/60" : "border-line bg-h-f9fafb",
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={clsx(
                  "size-2.5 rounded-full",
                  state.isPublished && isSaved ? "bg-ok shadow-[0_0_0_4px_rgba(18,183,106,0.15)]" : "bg-h-98a2b3",
                )}
              />
              <p className="font-semibold text-ink">
                {!isSaved ? "الصفحة لسه ما اتعملتش" : state.isPublished ? "الصفحة منشورة" : "الصفحة مش منشورة"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowPreview(true)}
                className={clsx(buttonClass("secondary", "sm"), "2xl:hidden")}
              >
                <Eye size={15} />
                معاينة
              </button>
              {isSaved ? (
                <a href={`/l/${state.slug}`} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
                  <ExternalLink size={15} />
                  افتح الصفحة
                </a>
              ) : null}
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-4">
            <Switch
              checked={state.isPublished}
              onChange={(value) => update("isPublished", value)}
              label="نشر الصفحة"
              hint="لما تتقفل، أي حد يفتح الرابط هيشوف «الصفحة غير متاحة حاليًا». إنت بس تشوف معاينة."
            />
            <Switch
              checked={state.acceptRequests}
              onChange={(value) => update("acceptRequests", value)}
              label="استقبال طلبات من الصفحة"
              hint="الطلب بينزل أوردر مباشرة في صفحة الطلبات (والدكتور بيتربط برقم موبايله أو بيتضاف جديد). لو قفلتها الصفحة تفضل ظاهرة بالخدمات وأرقام التواصل، من غير فورم الطلب."
            />
          </div>

          <div className="mt-5" data-lp-error={errors.slug ? "true" : undefined}>
            <p className="mb-1.5 text-sm font-medium text-h-344054">رابط الصفحة</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div
                dir="ltr"
                className={clsx(
                  "flex h-10 min-w-0 flex-1 items-center overflow-hidden rounded-lg border bg-h-ffffff text-sm focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15",
                  errors.slug ? "border-danger" : "border-h-d0d5dd",
                )}
              >
                <span className="shrink-0 border-e border-line bg-h-f9fafb px-3 py-2.5 text-muted">{appUrl.replace(/^https?:\/\//, "")}/l/</span>
                <input
                  value={state.slug}
                  onChange={(event) => {
                    update("slug", normalizeSlugInput(event.target.value).slice(0, 40));
                    setSlugStatus(null);
                  }}
                  onBlur={async () => {
                    const local = slugError(state.slug);
                    if (local) return setSlugStatus({ ok: false, message: local });
                    setSlugStatus(await checkSlugAvailable(state.slug));
                  }}
                  className="h-full min-w-0 flex-1 bg-transparent px-3 text-ink outline-none"
                  placeholder="my-lab"
                  spellCheck={false}
                  autoCapitalize="off"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  } catch {
                    // مش مهم
                  }
                }}
                className={buttonClass("secondary")}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? "اتنسخ" : "انسخ الرابط"}
              </button>
            </div>
            {errors.slug ? (
              <ErrorText>{errors.slug}</ErrorText>
            ) : slugStatus ? (
              <p className={clsx("mt-1.5 text-[13px]", slugStatus.ok ? "text-ok" : "text-danger")}>{slugStatus.message}</p>
            ) : (
              <p className="mt-1.5 text-[13px] text-muted">حروف إنجليزي صغيرة وأرقام وشرطة. ابعته للدكاترة على الواتساب أو حطه في البايو.</p>
            )}
          </div>
        </div>

        {/* ===== الهوية ===== */}
        <Section icon={Store} title="شكل الصفحة" description="الاسم والمدينة من «بيانات المعمل». هنا اللوجو والكلام والألوان.">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex size-16 items-center justify-center overflow-hidden rounded-2xl border border-line bg-h-f9fafb text-2xl font-bold text-brand">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="لوجو المعمل" className="size-full object-cover" />
              ) : (
                lab.name.replace(/^معمل\s+/, "").charAt(0)
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">{lab.name}</p>
              <Link href="/settings?tab=lab" className="text-[13px] text-brand hover:underline">
                غيّر الاسم أو المدينة
              </Link>
            </div>
            <div className="flex gap-2">
              <input
                ref={logoInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(event) => {
                  void onLogo(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <button type="button" disabled={logoBusy} onClick={() => logoInput.current?.click()} className={buttonClass("secondary", "sm")}>
                {logoBusy ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} />}
                {logoUrl ? "غيّر اللوجو" : "ارفع لوجو"}
              </button>
              {logoUrl ? (
                <button type="button" disabled={logoBusy} onClick={onRemoveLogo} className={buttonClass("ghost", "sm")}>
                  شيل
                </button>
              ) : null}
            </div>
          </div>

          <div data-lp-error={errors.tagline ? "true" : undefined}>
            <Field label="جملة تعريفية" action={<Counter value={state.tagline} max={PAGE_TEXT_LIMITS.tagline} />} error={errors.tagline}>
              <input
                value={state.tagline}
                onChange={(event) => update("tagline", event.target.value)}
                className={inputClass}
                placeholder="زيركون وإيماكس بجودة عالية وتسليم في الميعاد"
                maxLength={PAGE_TEXT_LIMITS.tagline + 10}
              />
            </Field>
          </div>
          <div data-lp-error={errors.description ? "true" : undefined}>
            <Field label="نبذة عن المعمل" action={<Counter value={state.description} max={PAGE_TEXT_LIMITS.description} />} error={errors.description}>
              <textarea
                value={state.description}
                onChange={(event) => update("description", event.target.value)}
                rows={4}
                className={textareaClass}
                placeholder="خبرة كام سنة، الأجهزة والخامات اللي بتشتغل بيها، مناطق التوصيل…"
              />
            </Field>
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-h-344054">
              <Palette size={15} />
              ألوان الصفحة
            </p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {THEME_KEYS.map((key) => {
                const theme = LAB_PAGE_THEMES[key];
                const selected = state.theme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => update("theme", key)}
                    className={clsx(
                      "group flex flex-col items-center gap-1.5 rounded-xl border p-2 text-[12px] transition",
                      selected ? "border-brand ring-2 ring-brand/20" : "border-line hover:border-h-98a2b3",
                    )}
                  >
                    <span
                      className="relative h-9 w-full rounded-lg"
                      style={{ background: `linear-gradient(140deg, ${theme.from}, ${theme.via} 60%, ${theme.to})` }}
                    >
                      {selected ? (
                        <span className="absolute inset-0 flex items-center justify-center text-white">
                          <Check size={18} />
                        </span>
                      ) : null}
                    </span>
                    <span className={selected ? "font-semibold text-ink" : "text-muted"}>{theme.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </Section>

        {/* ===== التواصل والمواعيد ===== */}
        <Section icon={Phone} title="التواصل والمواعيد" description="بتظهر كزراير اتصال وواتساب، ومواعيد الشغل بتقول للدكتور المعمل فاتح ولا لأ.">
          <div className="grid gap-4 sm:grid-cols-2">
            <div data-lp-error={errors.whatsapp ? "true" : undefined}>
              <Field label="رقم الواتساب" error={errors.whatsapp}>
                <input
                  value={state.whatsapp}
                  onChange={(event) => update("whatsapp", event.target.value)}
                  className={inputClass}
                  dir="ltr"
                  inputMode="tel"
                  placeholder="01012345678"
                />
              </Field>
            </div>
            <div data-lp-error={errors.phone ? "true" : undefined}>
              <Field label="رقم الاتصال" error={errors.phone}>
                <input
                  value={state.phone}
                  onChange={(event) => update("phone", event.target.value)}
                  className={inputClass}
                  dir="ltr"
                  inputMode="tel"
                  placeholder="0221234567"
                />
              </Field>
            </div>
          </div>
          <div data-lp-error={errors.address ? "true" : undefined}>
            <Field label="العنوان" error={errors.address} hint="بيظهر مع زرار «افتح على الخريطة».">
              <input
                value={state.address}
                onChange={(event) => update("address", event.target.value)}
                className={inputClass}
                placeholder="15 شارع التحرير، الدقي"
              />
            </Field>
          </div>

          <div className="rounded-xl border border-line p-4" data-lp-error={errors.hours ? "true" : undefined}>
            <Switch checked={state.showHours} onChange={(value) => update("showHours", value)} label="اعرض مواعيد الشغل" />
            {state.showHours ? (
              <ul className="mt-4 flex flex-col gap-2">
                {state.hours.map((day, index) => (
                  <li key={DAY_NAMES[index]} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                    <span className="w-20 shrink-0 text-sm font-medium text-ink">{DAY_NAMES[index]}</span>
                    <label className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted">
                      <input
                        type="checkbox"
                        checked={day.closed}
                        onChange={(event) =>
                          update(
                            "hours",
                            state.hours.map((item, i) => (i === index ? { ...item, closed: event.target.checked } : item)),
                          )
                        }
                        className="size-4 accent-[var(--color-brand)]"
                      />
                      إجازة
                    </label>
                    {day.closed ? null : (
                      <span className="flex flex-1 items-center gap-2" dir="ltr">
                        <input
                          type="time"
                          value={day.open}
                          onChange={(event) =>
                            update("hours", state.hours.map((item, i) => (i === index ? { ...item, open: event.target.value } : item)))
                          }
                          className={clsx(inputClass, "h-9 min-w-0")}
                        />
                        <span className="text-muted">–</span>
                        <input
                          type="time"
                          value={day.close}
                          onChange={(event) =>
                            update("hours", state.hours.map((item, i) => (i === index ? { ...item, close: event.target.value } : item)))
                          }
                          className={clsx(inputClass, "h-9 min-w-0")}
                        />
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            <ErrorText>{errors.hours}</ErrorText>
          </div>
        </Section>

        {/* ===== الخدمات ===== */}
        <Section
          id="lp-services"
          icon={ListChecks}
          title="الخدمات"
          description="الدكتور بيختار منها في الفورم. السعر اختياري، وبيظهر للدكتور بس لو فعّلت «اعرض السعر» (الفنيين ما بيشوفوش أسعار)."
        >
          <div data-lp-error={errors.services ? "true" : undefined}>
            <ErrorText>{errors.services}</ErrorText>
          </div>
          {state.services.length === 0 ? (
            <p className="rounded-lg bg-h-f9fafb px-4 py-6 text-center text-sm text-muted">مفيش خدمات لسه. ضيف خدمة أو رجّع الخدمات الأساسية.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {state.services.map((service, index) => (
                <li key={service.id} className="rounded-xl border border-line bg-h-ffffff p-3">
                  <div className="flex items-start gap-2">
                    <div className="flex shrink-0 flex-col">
                      <button
                        type="button"
                        aria-label="لفوق"
                        disabled={index === 0}
                        onClick={() => moveService(index, -1)}
                        className="rounded p-1 text-muted hover:bg-h-f2f4f7 disabled:opacity-30"
                      >
                        <ArrowUp size={15} />
                      </button>
                      <button
                        type="button"
                        aria-label="لتحت"
                        disabled={index === state.services.length - 1}
                        onClick={() => moveService(index, 1)}
                        className="rounded p-1 text-muted hover:bg-h-f2f4f7 disabled:opacity-30"
                      >
                        <ArrowDown size={15} />
                      </button>
                    </div>
                    <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                      <input
                        value={service.name}
                        onChange={(event) => updateService(service.id, { name: event.target.value.slice(0, 60) })}
                        className={clsx(inputClass, !service.name.trim() && "border-danger/60")}
                        placeholder="اسم الخدمة"
                        aria-label="اسم الخدمة"
                      />
                      <input
                        value={service.note}
                        onChange={(event) => updateService(service.id, { note: event.target.value.slice(0, 80) })}
                        className={inputClass}
                        placeholder="وصف قصير (اختياري)"
                        aria-label="وصف الخدمة"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={`امسح ${service.name}`}
                      onClick={() => update("services", state.services.filter((item) => item.id !== service.id))}
                      className="rounded-lg p-2 text-muted hover:bg-h-fef3f2 hover:text-danger"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3 ps-8">
                    <label className="flex items-center gap-2 text-[13px] text-muted">
                      ابتداءً من
                      <input
                        value={service.priceFrom ?? ""}
                        onChange={(event) => {
                          const digits = event.target.value.replace(/[^\d٠-٩]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
                          const price = digits ? Math.min(Number(digits), 1_000_000) : null;
                          updateService(service.id, { priceFrom: price, showPrice: price === null ? false : service.showPrice });
                        }}
                        inputMode="numeric"
                        dir="ltr"
                        className={clsx(inputClass, "h-8 w-28")}
                        placeholder="—"
                      />
                      ج
                    </label>
                    <label className={clsx("flex items-center gap-1.5 text-[13px]", service.priceFrom === null ? "text-h-98a2b3" : "text-ink")}>
                      <input
                        type="checkbox"
                        disabled={service.priceFrom === null}
                        checked={service.showPrice}
                        onChange={(event) => updateService(service.id, { showPrice: event.target.checked })}
                        className="size-4 accent-[var(--color-brand)]"
                      />
                      اعرض السعر للدكتور
                    </label>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={state.services.length >= MAX_SERVICES}
              onClick={() =>
                update("services", [...state.services, { id: newId("s"), name: "", note: "", priceFrom: null, showPrice: false }])
              }
              className={buttonClass("secondary", "sm")}
            >
              <Plus size={15} />
              ضيف خدمة
            </button>
            <button
              type="button"
              onClick={() => {
                const existing = new Set(state.services.map((service) => service.name.trim()));
                const missing = defaultServices()
                  .filter((service) => !existing.has(service.name))
                  .map((service) => ({ ...service, id: newId("s") }));
                update("services", [...state.services, ...missing].slice(0, MAX_SERVICES));
              }}
              className={buttonClass("ghost", "sm")}
            >
              <RotateCcw size={15} />
              ضيف الخدمات الأساسية
            </button>
          </div>
        </Section>

        {/* ===== الفورم ===== */}
        <Section icon={MessageSquareText} title="فورم الطلب" description="اسم الدكتور وموبايله والخدمة والأسنان دايمًا موجودين وإجباريين. اختار الباقي، وضيف أسئلتك.">
          <div className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(FORM_OPTION_LABELS) as (keyof LabPageForm)[]).map((key) => (
              <div key={key} className="rounded-xl border border-line p-3">
                <Switch
                  checked={key === "teeth" ? true : state.form[key]}
                  disabled={key === "teeth"}
                  onChange={(value) => update("form", { ...state.form, [key]: key === "teeth" ? true : value })}
                  label={FORM_OPTION_LABELS[key].label}
                  hint={FORM_OPTION_LABELS[key].hint}
                />
              </div>
            ))}
          </div>

          <div className="mt-2">
            <p className="text-sm font-medium text-h-344054">أسئلة إضافية</p>
            <p className="mt-0.5 text-[13px] text-muted">مثلاً: «نوع الخامة»، «محتاج بروفة؟»، «اسم المساعد». لحد {MAX_FIELDS} أسئلة.</p>
          </div>
          {state.fields.length ? (
            <ul className="flex flex-col gap-2.5">
              {state.fields.map((field) => (
                <li key={field.id} className="rounded-xl border border-line p-3">
                  <div className="flex items-start gap-2">
                    <input
                      value={field.label}
                      onChange={(event) => updateField(field.id, { label: event.target.value.slice(0, 80) })}
                      className={clsx(inputClass, "flex-1", !field.label.trim() && "border-danger/60")}
                      placeholder="السؤال"
                      aria-label="السؤال"
                    />
                    <div className="inline-flex shrink-0 rounded-lg border border-line p-0.5 text-[13px]">
                      {(["text", "choice"] as const).map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() =>
                            updateField(field.id, {
                              type,
                              options: type === "choice" && field.options.length === 0 ? ["", ""] : field.options,
                            })
                          }
                          className={clsx(
                            "rounded-md px-2.5 py-1.5",
                            field.type === type ? "bg-brand text-white" : "text-muted hover:text-ink",
                          )}
                        >
                          {type === "text" ? "نص" : "اختيارات"}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      aria-label="امسح السؤال"
                      onClick={() => update("fields", state.fields.filter((item) => item.id !== field.id))}
                      className="rounded-lg p-2 text-muted hover:bg-h-fef3f2 hover:text-danger"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {field.type === "choice" ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {field.options.map((option, optionIndex) => (
                        <span key={optionIndex} className="inline-flex items-center rounded-lg border border-line bg-h-f9fafb">
                          <input
                            value={option}
                            onChange={(event) =>
                              updateField(field.id, {
                                options: field.options.map((item, i) => (i === optionIndex ? event.target.value.slice(0, 40) : item)),
                              })
                            }
                            className="h-8 w-28 bg-transparent px-2 text-sm text-ink outline-none"
                            placeholder={`اختيار ${optionIndex + 1}`}
                          />
                          <button
                            type="button"
                            aria-label="امسح الاختيار"
                            onClick={() => updateField(field.id, { options: field.options.filter((_, i) => i !== optionIndex) })}
                            className="px-1.5 text-muted hover:text-danger"
                          >
                            <X size={14} />
                          </button>
                        </span>
                      ))}
                      {field.options.length < MAX_FIELD_OPTIONS ? (
                        <button
                          type="button"
                          onClick={() => updateField(field.id, { options: [...field.options, ""] })}
                          className={buttonClass("ghost", "sm")}
                        >
                          <Plus size={14} />
                          اختيار
                        </button>
                      ) : null}
                      {field.options.filter((option) => option.trim()).length < 2 ? (
                        <span className="text-[12px] text-danger">لازم اختيارين على الأقل، وإلا السؤال مش هيظهر.</span>
                      ) : null}
                    </div>
                  ) : null}
                  <label className="mt-2 flex items-center gap-1.5 text-[13px] text-ink">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(event) => updateField(field.id, { required: event.target.checked })}
                      className="size-4 accent-[var(--color-brand)]"
                    />
                    إجباري
                  </label>
                </li>
              ))}
            </ul>
          ) : null}
          <div>
            <button
              type="button"
              disabled={state.fields.length >= MAX_FIELDS}
              onClick={() => update("fields", [...state.fields, { id: newId("f"), label: "", type: "text", options: [], required: false }])}
              className={buttonClass("secondary", "sm")}
            >
              <Plus size={15} />
              ضيف سؤال
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div data-lp-error={errors.intro ? "true" : undefined}>
              <Field label="رسالة فوق الفورم" action={<Counter value={state.intro} max={PAGE_TEXT_LIMITS.message} />} error={errors.intro}>
                <textarea
                  value={state.intro}
                  onChange={(event) => update("intro", event.target.value)}
                  rows={3}
                  className={textareaClass}
                  placeholder="املا البيانات وهنكلمك خلال ساعة نأكد التفاصيل."
                />
              </Field>
            </div>
            <div data-lp-error={errors.thankYou ? "true" : undefined}>
              <Field label="رسالة الشكر بعد الإرسال" action={<Counter value={state.thankYou} max={PAGE_TEXT_LIMITS.message} />} error={errors.thankYou}>
                <textarea
                  value={state.thankYou}
                  onChange={(event) => update("thankYou", event.target.value)}
                  rows={3}
                  className={textareaClass}
                  placeholder="شكرًا يا دكتور! المندوب هيعدّي يستلم الطبعة النهارده."
                />
              </Field>
            </div>
          </div>
        </Section>

        {/* ===== شريط الحفظ ===== */}
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-h-ffffff/95 px-4 py-3 shadow-lg backdrop-blur">
          <p
            role={message ? "status" : undefined}
            className={clsx(
              "text-sm",
              message?.tone === "ok" ? "text-ok" : message?.tone === "danger" ? "text-danger" : "text-muted",
            )}
          >
            {message?.text ?? (dirty ? "فيه تعديلات لسه ما اتحفظتش." : isSaved ? "كل التعديلات محفوظة." : "احفظ عشان الصفحة تتعمل.")}
          </p>
          <button type="button" onClick={save} disabled={saving || (!dirty && isSaved)} className={buttonClass("primary")}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            {isSaved ? "حفظ التعديلات" : "احفظ واعمل الصفحة"}
          </button>
        </div>
      </div>

      {/* ===== المعاينة ===== */}
      <aside className="hidden 2xl:block">
        <div className="sticky top-6">
          <p className="mb-3 flex items-center justify-center gap-1.5 text-[13px] text-muted">
            <Eye size={14} />
            معاينة حيّة على الموبايل
          </p>
          <PhonePreview>{preview}</PhonePreview>
        </div>
      </aside>

      {showPreview ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="معاينة الصفحة"
          className="fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm 2xl:hidden"
          onClick={(event) => {
            if (event.target === event.currentTarget) setShowPreview(false);
          }}
        >
          <button
            type="button"
            onClick={() => setShowPreview(false)}
            className="mb-3 inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-slate-800 shadow"
          >
            <X size={16} />
            قفل المعاينة
          </button>
          <PhonePreview>{preview}</PhonePreview>
        </div>
      ) : null}
    </div>
  );
}

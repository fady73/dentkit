"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  Banknote,
  Box,
  CheckCircle2,
  ChevronDown,
  CloudUpload,
  FilePlus2,
  IdCard,
  Loader2,
  ListChecks,
  MessageCircle,
  RotateCcw,
  ShieldCheck,
  Smile,
  Stethoscope,
  Timer,
  Trash2,
} from "lucide-react";
import clsx from "clsx";
import { DateField } from "@/components/date-field";
import { NewDoctorModal, type CreatedDoctor } from "@/components/new-doctor-modal";
import { ToothChart } from "@/components/tooth-chart";
import { Card, buttonClass } from "@/components/ui";
import { effectivePrice, formatEGP } from "@/lib/domain/billing";
import { SHADES, SHADE_INFO, isShade } from "@/lib/domain/catalog";
import { isValidIsoDate } from "@/lib/domain/dates";
import { orderQuantity, parsePriceInput, round2, type UnitType } from "@/lib/domain/pricing";
import { bridgePontics, formatTeethUniversal, normalizeTeeth, teethOfJaw } from "@/lib/domain/teeth";
import type { CatalogRow } from "@/lib/types";
import { createOrder, type OrderFormState } from "@/app/(app)/orders/actions";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

type Props = {
  doctors: { id: string; name: string; clinic: string | null }[];
  procedures: CatalogRow[];
  isOwner: boolean;
  /** المسند لهم (للمالك بس). فاضية = مفيش اختيار إسناد. */
  assignees?: { id: string; name: string; role: "owner" | "technician" }[];
  doctorPrices: Record<string, Record<string, number>>;
  defaultPrices: Record<string, number>;
  initial: {
    doctor_id?: string;
    patient_name?: string;
    procedure_code?: string;
    shade?: string;
    notes?: string;
    teeth?: string[];
    price?: string;
    kind?: "remake" | "repair";
    parent_id?: string;
  };
  followUpLabel?: string;
  whatsappDefault: boolean;
  today: string;
  /** درايف المعمل مربوط (أو الرفع على Supabase). false = الملفات مش هتترفع */
  driveConnected?: boolean;
};

const MATERIAL_OPTIONS = ["Zirconia Katana HT", "Zirconia Multilayer", "E-max (IPS Lithium Disilicate)", "PMMA", "PFM (معدن + بورسلين)", "Acrylic"];
const MARGIN_OPTIONS = ["Deep Chamfer 0.8mm", "Chamfer 0.5mm", "Shoulder 1mm", "Knife Edge", "Heavy Chamfer"];
const FINISH_OPTIONS = ["Glazed High Lustre", "Polished", "Stained & Glazed", "Matte"];
const UNIT_NOUN: Record<UnitType, string> = { per_tooth: "سن", per_jaw: "فك", per_case: "حالة" };

const DRAFT_KEY = "maal-order-draft-v1";

const fieldClass =
  "h-10 w-full rounded-lg border border-h-d0d5dd bg-h-ffffff ps-9 pe-3 text-sm text-ink shadow-sm outline-none placeholder:text-h-98a2b3 focus:border-brand focus:bg-h-ffffff focus:ring-2 focus:ring-brand/15";

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function Label({
  htmlFor,
  required,
  aside,
  children,
}: {
  htmlFor?: string;
  required?: boolean;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <label htmlFor={htmlFor} className="flex items-center gap-1 text-sm font-medium text-ink">
        {children}
        {required ? <span className="text-danger">*</span> : null}
      </label>
      {aside}
    </div>
  );
}

function Leading({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={clsx("pointer-events-none absolute inset-y-0 start-2.5 flex items-center text-h-98a2b3", className)}>
      {children}
    </span>
  );
}

// سنّة صغيرة بلون الدرجة (بدون لون = حدود منقطة)
function ShadeTooth({ color, size = 30 }: { color?: string; size?: number }) {
  const id = useId();
  return (
    <svg viewBox="0 0 24 32" width={(size * 24) / 32} height={size} aria-hidden className="shrink-0">
      {color ? (
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="35%" stopColor={color} />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>
      ) : null}
      <path
        d="M5 9 C5 4 8 2 12 2 C16 2 19 4 19 9 C19 15 18 21 16.5 26 C16 28 14.5 29.5 13 29.5 C12.4 29.5 12.2 27.5 12 27.5 C11.8 27.5 11.6 29.5 11 29.5 C9.5 29.5 8 28 7.5 26 C6 21 5 15 5 9 Z"
        fill={color ? `url(#${id})` : "none"}
        stroke={color ? "rgba(0,0,0,0.28)" : "#98a2b3"}
        strokeWidth={1.2}
        strokeDasharray={color ? undefined : "2.5 2"}
      />
      {color ? <ellipse cx="9.5" cy="9" rx="2" ry="3.2" fill="#fff" opacity="0.35" /> : null}
    </svg>
  );
}

function ErrorText({ children }: { children?: string }) {
  return children ? <p className="mt-1 text-[13px] text-danger">{children}</p> : null;
}

const MAX_FILE_BYTES = 15 * 1024 * 1024;

function orderFieldErrors(input: {
  doctorId: string;
  patient: string;
  procedure: string;
  teeth: string[];
  dueDate: string;
  shade: string;
  isOwner: boolean;
  price: string;
  hasSuggestedPrice: boolean;
  files: File[];
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.doctorId) errors.doctor_id = "اختار الدكتور.";
  if (!input.patient.trim()) errors.patient_name = "اكتب اسم المريض.";
  if (!input.procedure) errors.procedure_code = "اختار التركيبة.";
  if (input.teeth.length === 0) errors.teeth = "اختار سنة من رسمة الأسنان.";
  if (!isValidIsoDate(input.dueDate)) errors.due_date = "اكتب ميعاد التسليم.";
  if (!isShade(input.shade)) errors.shade = "اختار لون من القائمة.";
  if (input.isOwner) {
    const parsed = parsePriceInput(input.price);
    if (!parsed.ok) errors.price = parsed.error;
    else if (parsed.value == null && !input.hasSuggestedPrice) errors.price = "اكتب السعر.";
  }
  if (input.files.length > 10) errors.files = "أقصى حاجة 10 ملفات.";
  else if (input.files.some((file) => file.size > MAX_FILE_BYTES)) errors.files = "كل ملف لازم يكون 15 ميجا أو أقل.";
  return errors;
}

export function OrderForm({
  doctors,
  procedures,
  isOwner,
  assignees = [],
  doctorPrices,
  defaultPrices,
  initial,
  followUpLabel,
  whatsappDefault,
  today,
  driveConnected,
}: Props) {
  const [state, formAction, pending] = useActionState<OrderFormState, FormData>(createOrder, null);
  const [checked, setChecked] = useState(false);
  const canDraft = !initial.kind;

  const [doctorId, setDoctorId] = useState(initial.doctor_id ?? "");
  const [doctorOptions, setDoctorOptions] = useState(doctors);
  const [patient, setPatient] = useState(initial.patient_name ?? "");
  const [procedure, setProcedure] = useState(initial.procedure_code ?? "");
  const [shade, setShade] = useState(initial.shade ?? "غير محدد");
  const [dueDate, setDueDate] = useState("");
  const [teeth, setTeeth] = useState<string[]>(() => normalizeTeeth(initial.teeth ?? []));
  const [material, setMaterial] = useState("");
  const [margin, setMargin] = useState("");
  const [finish, setFinish] = useState("");
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [priceText, setPriceText] = useState(initial.price ?? "");
  const [priceEdited, setPriceEdited] = useState(initial.price !== undefined);
  const [whatsapp, setWhatsapp] = useState(whatsappDefault);
  const [files, setFiles] = useState<File[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const formErrorRef = useRef<HTMLParagraphElement>(null);

  const doctor = doctorOptions.find((d) => d.id === doctorId);

  function onDoctorCreated(created: CreatedDoctor) {
    setDoctorOptions((list) => [...list, created].sort((a, b) => a.name.localeCompare(b.name, "ar")));
    setDoctorId(created.id);
  }

  // سعر صفر = مفيش سعر متحدد: الخانة بتفضل فاضية والسعر لازم يتكتب يدوي
  const doctorPrice = doctorId && procedure ? (effectivePrice(doctorPrices[doctorId]?.[procedure]) ?? undefined) : undefined;
  const defaultPrice = procedure ? (effectivePrice(defaultPrices[procedure]) ?? undefined) : undefined;
  const suggested = doctorPrice ?? defaultPrice;
  const missingPrice = Boolean(procedure) && suggested == null;

  // الكمية × سعر الوحدة. نفس منطق قاعدة البيانات (order_quantity في migration 028).
  const selectedProcedure = procedures.find((p) => p.code === procedure);
  const pontics = bridgePontics(teeth);
  const quantity = selectedProcedure
    ? orderQuantity({
        unitType: selectedProcedure.unit_type,
        includePontics: selectedProcedure.include_pontics,
        teeth,
        pontics,
      })
    : 0;
  const autoTotal = selectedProcedure && suggested != null ? round2(quantity * suggested) : null;
  const priceValue = priceEdited ? priceText : autoTotal != null ? String(autoTotal) : "";
  const manualParsed = parsePriceInput(priceText);
  const isManualPrice =
    priceEdited && (autoTotal == null || !manualParsed.ok || manualParsed.value !== autoTotal);

  // عدد الأيام المتبقية للتسليم (تاريخ بتوقيت القاهرة)
  const dueDays = dueDate ? Math.round((Date.parse(dueDate) - Date.parse(today)) / 86_400_000) : null;
  const dueHint =
    dueDays === null
      ? undefined
      : dueDays > 0
        ? `متبقي ${formatCount(dueDays, NOUNS.day)}`
        : dueDays === 0
          ? "التسليم النهارده"
          : `متأخر ${formatCount(-dueDays, NOUNS.day)}`;

  const shadeInfo = SHADE_INFO[shade];

  // ---------- المسودة (محفوظة في المتصفح) ----------
  function saveDraft() {
    if (!canDraft) return;
    const empty =
      !doctorId && !patient && !procedure && !dueDate && !notes && !material && !margin && !finish && teeth.length === 0;
    try {
      if (empty) {
        localStorage.removeItem(DRAFT_KEY);
        setSavedAt(null);
        return;
      }
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          doctorId,
          patient,
          procedure,
          shade,
          dueDate,
          notes,
          material,
          margin,
          finish,
          priceText: priceEdited ? priceText : "",
          priceEdited,
          teeth,
          whatsapp,
        }),
      );
      setSavedAt(new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }));
    } catch {
      // التخزين المحلي مش متاح: مفيش مسودة، والفورم شغال عادي
    }
  }

  function applyDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) {
        setDraftReady(false);
        return;
      }
      const draft = JSON.parse(raw) as Record<string, unknown>;
      const draftDoctor = text(draft.doctorId);
      if (!initial.doctor_id && doctors.some((d) => d.id === draftDoctor)) setDoctorId(draftDoctor);
      setPatient(text(draft.patient));
      setProcedure(text(draft.procedure));
      if (isShade(text(draft.shade))) setShade(text(draft.shade));
      setDueDate(text(draft.dueDate));
      setNotes(text(draft.notes));
      setMaterial(text(draft.material));
      setMargin(text(draft.margin));
      setFinish(text(draft.finish));
      if (draft.priceEdited === true) {
        setPriceEdited(true);
        setPriceText(text(draft.priceText));
      }
      if (Array.isArray(draft.teeth)) {
        setTeeth(normalizeTeeth(draft.teeth.filter((t): t is string => typeof t === "string")));
      }
      if (typeof draft.whatsapp === "boolean") setWhatsapp(draft.whatsapp);
      setSavedAt("مسودة مسترجعة");
    } catch {
      // مسودة تالفة، نتجاهلها
    }
    setDraftReady(false);
  }

  // المسودة موجودة بس مش بتتحمل لوحدها، عشان الطلب الجديد يفضل فاضي والتقويم على الشهر الحالي
  useEffect(() => {
    if (canDraft) {
      try {
        if (localStorage.getItem(DRAFT_KEY)) setDraftReady(true);
      } catch {
        // ignore
      }
    }
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydrated || draftReady) return;
    const timer = setTimeout(saveDraft, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, draftReady, doctorId, patient, procedure, shade, dueDate, notes, material, margin, finish, priceText, priceEdited, teeth, whatsapp]);

  // لو الحفظ فشل (خطأ تحقق) نرجّع المسودة لأننا مسحناها عند الإرسال
  useEffect(() => {
    if (state) saveDraft();
    if (state?.error || state?.fieldErrors) formErrorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function clearDraft() {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
  }

  // ---------- الملفات ----------
  function syncInput(next: File[]) {
    const input = fileInput.current;
    if (!input) return;
    const transfer = new DataTransfer();
    next.forEach((file) => transfer.items.add(file));
    input.files = transfer.files;
  }

  // React بيصفّر الفورم بعد كل إرسال، فنرجّع الملفات المختارة
  useEffect(() => {
    syncInput(files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function addFiles(list: FileList | File[]) {
    const next = [...files, ...Array.from(list)].slice(0, 10);
    setFiles(next);
    syncInput(next);
  }

  function removeFile(index: number) {
    const next = files.filter((_, i) => i !== index);
    setFiles(next);
    syncInput(next);
  }

  const localErrors = checked
    ? orderFieldErrors({
        doctorId,
        patient,
        procedure,
        teeth,
        dueDate,
        shade,
        isOwner,
        price: priceValue,
        hasSuggestedPrice: suggested != null,
        files,
      })
    : {};
  const errors = { ...state?.fieldErrors, ...localErrors };
  const ready = Object.keys(orderFieldErrors({
    doctorId,
    patient,
    procedure,
    teeth,
    dueDate,
    shade,
    isOwner,
    price: priceValue,
    hasSuggestedPrice: suggested != null,
    files,
  })).length === 0;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const next = orderFieldErrors({
      doctorId,
      patient,
      procedure,
      teeth,
      dueDate,
      shade,
      isOwner,
      price: priceValue,
      hasSuggestedPrice: suggested != null,
      files,
    });
    if (Object.keys(next).length) {
      event.preventDefault();
      setChecked(true);
      window.setTimeout(() => formErrorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
      return;
    }
    clearDraft();
  }

  return (
    <form action={formAction} onSubmit={onSubmit} noValidate>
      {initial.kind ? <input type="hidden" name="kind" value={initial.kind} /> : null}
      {initial.parent_id ? <input type="hidden" name="parent_id" value={initial.parent_id} /> : null}
      <input type="hidden" name="doctor_id" value={doctorId} />
      <input type="hidden" name="procedure_code" value={procedure} />
      {isOwner && priceEdited ? <input type="hidden" name="price_manual" value="1" /> : null}
      {teeth.map((tooth) => (
        <input key={tooth} type="hidden" name="teeth" value={tooth} />
      ))}

      {/* الهيدر */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-lg bg-h-e6f4f3 text-brand shadow-sm">
            <FilePlus2 size={20} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold">تسجيل طلب معمل جديد</h1>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-h-c3e7e4 px-2.5 py-0.5 text-[12px] font-medium text-h-486867">
                <span className="size-1.5 rounded-full bg-brand" />
                {initial.kind ? (initial.kind === "remake" ? "إعادة تصنيع" : "إصلاح") : "مسودة"}
              </span>
            </div>
            <p className="mt-0.5 text-[13px] text-muted">
              اكتب تفاصيل الحالة وحدد مكان التركيبة على رسمة الأسنان
            </p>
          </div>
        </div>
        {canDraft && draftReady ? (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={applyDraft} className={buttonClass("primary", "sm")}>
              استكمال المسودة
            </button>
            <button
              type="button"
              onClick={() => {
                clearDraft();
                setDraftReady(false);
                setSavedAt(null);
              }}
              className={buttonClass("secondary", "sm")}
            >
              مسودة جديدة
            </button>
          </div>
        ) : canDraft ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-h-ffffff px-3 py-1.5 text-[13px] text-muted shadow-sm">
            <Timer size={16} className="text-brand" />
            حفظ تلقائي للمسودة: {savedAt ?? "لسه"}
          </span>
        ) : null}
      </div>

      {followUpLabel ? (
        <div className="mb-6 rounded-lg border border-h-fedf89 bg-h-fffaeb px-4 py-3 text-sm text-warn">{followUpLabel}</div>
      ) : null}


      <div className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* ----- الفورم ----- */}
        <Card className="space-y-5 p-6 xl:col-span-5">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <span className="size-2.5 rounded-full bg-brand" />
              بيانات الطلب الجديد
            </h2>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-h-98a2b3">ترقيم FDI</span>
          </div>

          {/* الدكتور */}
          <div>
            <Label htmlFor="doctor_id" required aside={<NewDoctorModal compact onCreated={onDoctorCreated} />}>
              الدكتور
            </Label>
            <div className="relative">
              <select
                id="doctor_id"
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                className={clsx(fieldClass, "cursor-pointer appearance-none pe-9")}
              >
                <option value="">اختار الدكتور</option>
                {doctorOptions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.clinic ? ` — ${d.clinic}` : ""}
                  </option>
                ))}
              </select>
              <Leading>
                <Stethoscope size={18} />
              </Leading>
              <span className="pointer-events-none absolute inset-y-0 end-2.5 flex items-center text-h-98a2b3">
                <ChevronDown size={18} />
              </span>
            </div>
            {doctorOptions.length === 0 ? (
              <p className="mt-1 text-[13px] text-muted">مفيش أطباء لسه. أضف أول دكتور من الزرار فوق.</p>
            ) : (
              <p className="mt-1.5 flex items-center gap-1 text-[11px] text-muted">
                <ShieldCheck size={13} className="text-h-98a2b3" />
                دكتور متسجل عندك، مش حساب دخول على السيستم
              </p>
            )}
            <ErrorText>{errors.doctor_id}</ErrorText>
          </div>

          {/* المريض */}
          <div>
            <Label
              htmlFor="patient_name"
              required
              aside={<span className="text-[12px] text-muted">للتعرف والتتبع فقط</span>}
            >
              اسم المريض
            </Label>
            <div className="relative">
              <input
                id="patient_name"
                name="patient_name"
                value={patient}
                onChange={(e) => setPatient(e.target.value)}
                placeholder="اسم المريض ثلاثي..."
                className={fieldClass}
              />
              <Leading>
                <IdCard size={18} />
              </Leading>
            </div>
            <ErrorText>{errors.patient_name}</ErrorText>
          </div>

          {/* التركيبة */}
          <div>
            <Label htmlFor="procedure_code" required>
              نوع التركيبة المطلوبة
            </Label>
            <div className="relative">
              <select
                id="procedure_code"
                value={procedure}
                onChange={(e) => setProcedure(e.target.value)}
                className={clsx(fieldClass, "cursor-pointer appearance-none pe-9 font-medium")}
              >
                <option value="">اختار التركيبة</option>
                {procedures.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
              <Leading className="text-brand">
                <Smile size={18} />
              </Leading>
              <span className="pointer-events-none absolute inset-y-0 end-2.5 flex items-center text-h-98a2b3">
                <ChevronDown size={18} />
              </span>
            </div>
            <ErrorText>{errors.procedure_code}</ErrorText>
          </div>

          {/* المادة / التراجع / التشطيب */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="material">المادة</Label>
              <input
                id="material"
                name="material"
                list="material-options"
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="مثال: Zirconia"
                className={clsx(fieldClass, "ps-3")}
              />
            </div>
            <div>
              <Label htmlFor="margin">خط التراجع</Label>
              <input
                id="margin"
                name="margin"
                list="margin-options"
                value={margin}
                onChange={(e) => setMargin(e.target.value)}
                placeholder="مثال: Chamfer"
                className={clsx(fieldClass, "ps-3")}
              />
            </div>
            <div>
              <Label htmlFor="finish">التشطيب</Label>
              <input
                id="finish"
                name="finish"
                list="finish-options"
                value={finish}
                onChange={(e) => setFinish(e.target.value)}
                placeholder="مثال: Glazed"
                className={clsx(fieldClass, "ps-3")}
              />
            </div>
          </div>
          <datalist id="material-options">
            {MATERIAL_OPTIONS.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
          <datalist id="margin-options">
            {MARGIN_OPTIONS.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
          <datalist id="finish-options">
            {FINISH_OPTIONS.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>

          {/* اللون */}
          <div>
            <input type="hidden" name="shade" value={shade} />
            <Label
              required
              aside={
                <span className="rounded bg-h-c3e7e4/60 px-2 py-0.5 text-[11px] font-semibold text-brand">
                  محدد: {shade}
                </span>
              }
            >
              درجة اللون (دليل الألوان VITA)
            </Label>
            <div className="flex items-stretch gap-3">
              <div className="flex w-24 shrink-0 flex-col items-center justify-center rounded-xl bg-gradient-to-b from-h-fbfcfe to-h-eceff6 p-3 text-center shadow-inner">
                <ShadeTooth color={shadeInfo?.color} size={64} />
                <span className="mt-1 text-base font-bold">{shade}</span>
                <span className="text-[10px] leading-4 text-muted">{shadeInfo?.group ?? "لسه متحددش"}</span>
              </div>
              <div className="grid flex-1 grid-cols-5 gap-1.5" role="radiogroup" aria-label="درجة اللون">
                {SHADES.map((s) => {
                  const info = SHADE_INFO[s];
                  const selected = shade === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      title={info ? `${s} — ${info.group}` : "اللون لسه متحددش"}
                      onClick={() => setShade(s)}
                      className={clsx(
                        "flex flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[12px] transition-all",
                        selected
                          ? "bg-h-e6f4f3 font-bold text-brand ring-2 ring-brand"
                          : "bg-h-f4f6fb text-ink hover:bg-h-e9edff",
                      )}
                    >
                      <ShadeTooth color={info?.color} size={30} />
                      {s === "غير محدد" ? "؟" : s}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="mt-1.5 text-[11px] text-muted">
              الألوان تقريبية على الشاشة، راجع دليل VITA الفعلي عند المطابقة.
            </p>
            <ErrorText>{errors.shade}</ErrorText>
          </div>

          {/* التسليم + السعر */}
          <div className={clsx("grid grid-cols-1 gap-4", isOwner && "sm:grid-cols-2")}>
            <div>
              <Label htmlFor="due_date" required>
                تاريخ التسليم المتفق عليه
              </Label>
              <DateField id="due_date" name="due_date" value={dueDate} onChange={setDueDate} />
              {dueHint ? (
                <p className="mt-1.5 flex items-center gap-1 text-[11px] text-brand">
                  <Timer size={13} />
                  {dueHint}
                </p>
              ) : null}
              <ErrorText>{errors.due_date}</ErrorText>
            </div>

            {isOwner ? (
              <div>
                <Label htmlFor="price" required>
                  السعر المتفق عليه
                </Label>
                <div className="relative">
                  <input
                    id="price"
                    name="price"
                    inputMode="decimal"
                    value={priceValue}
                    placeholder={missingPrice ? "اكتب السعر" : undefined}
                    onChange={(e) => {
                      setPriceEdited(true);
                      setPriceText(e.target.value);
                    }}
                    className={clsx(fieldClass, "pe-12 text-base font-bold text-brand")}
                    dir="ltr"
                  />
                  <Leading>
                    <Banknote size={18} />
                  </Leading>
                  <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-sm text-muted">
                    ج.م
                  </span>
                </div>
                {selectedProcedure && autoTotal != null && suggested != null ? (
                  <p className="mt-1.5 text-[12px] text-ink">
                    <span className="text-muted">الحساب: </span>
                    {quantity} {UNIT_NOUN[selectedProcedure.unit_type]} × {formatEGP(suggested)} ={" "}
                    <span className="font-semibold">{formatEGP(autoTotal)}</span>
                    {selectedProcedure.include_pontics && pontics.length ? (
                      <span className="text-muted"> (شامل {pontics.length} سن بديل)</span>
                    ) : null}
                  </p>
                ) : null}
                {missingPrice && !priceEdited ? (
                  <p className="mt-1.5 rounded-lg bg-h-fffaeb px-2.5 py-1.5 text-[12px] leading-5 text-warn">
                    مفيش سعر للنوع ده، اكتبه بإيدك.{" "}
                    <a href="/settings?tab=work" target="_blank" rel="noreferrer" className="font-semibold underline">
                      حدد سعر للنوع ده في قايمة الأسعار
                    </a>{" "}
                    عشان يتحسب لوحده بعد كده.
                  </p>
                ) : null}
                <p className="mt-1 truncate text-[11px] text-muted">
                  {suggested != null && doctor
                    ? doctorPrice != null
                      ? `سعر ${doctor.name} للبند ده: ${formatEGP(doctorPrice)}`
                      : `سعر المعمل الافتراضي للبند ده: ${formatEGP(suggested)}`
                    : "اختار الدكتور والتركيبة وهيظهر السعر."}
                </p>
                {isManualPrice ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="rounded-full bg-h-fffaeb px-2 py-0.5 font-semibold text-warn">معدّل يدويًا</span>
                    {autoTotal != null ? (
                      <button
                        type="button"
                        onClick={() => setPriceEdited(false)}
                        className="font-medium text-brand hover:underline"
                      >
                        رجوع للحساب التلقائي
                      </button>
                    ) : null}
                  </div>
                ) : null}
                <ErrorText>{errors.price}</ErrorText>
              </div>
            ) : null}
          </div>

          {/* الإسناد لفني (اختياري، للمالك) */}
          {isOwner && assignees.length > 0 ? (
            <div>
              <Label htmlFor="assigned_to" aside={<span className="text-[11px] text-h-98a2b3">اختياري</span>}>
                الفني المسؤول
              </Label>
              <select id="assigned_to" name="assigned_to" defaultValue=""
                className="h-10 w-full rounded-lg border border-h-d0d5dd bg-h-ffffff px-3 text-sm text-ink shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
              >
                <option value="">بدون إسناد (يظهر لكل الفنيين)</option>
                {assignees.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                    {person.role === "owner" ? " (المالك)" : ""}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-muted">الفني هيوصله إشعار بالطلب.</p>
            </div>
          ) : null}

          {/* الملاحظات */}
          <div>
            <Label htmlFor="notes" aside={<span className="text-[11px] text-h-98a2b3">تعليمات تشغيل CAD/CAM</span>}>
              ملاحظات المعمل والفني
            </Label>
            <textarea
              id="notes"
              name="notes"
              rows={3}
              dir="auto"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full resize-none rounded-lg border border-h-d0d5dd bg-h-ffffff p-3 text-sm text-ink shadow-sm outline-none focus:border-brand focus:bg-h-ffffff focus:ring-2 focus:ring-brand/15"
            />
          </div>

          {/* المرفقات */}
          <div>
            <Label
              aside={
                <span className="rounded bg-h-e0e8ff px-2 py-0.5 text-[11px] font-medium text-brand">
                  {files.length ? `${formatCount(files.length, NOUNS.file)} مرفوع` : "اختياري"}
                </span>
              }
            >
              مرفقات المسح والصور (STL / OBJ)
            </Label>
            {driveConnected === false ? (
              <p className="mb-2 rounded-lg bg-h-fffaeb px-3 py-2 text-[12px] leading-5 text-warn">
                {isOwner ? (
                  <>
                    <a href="/settings?tab=drive" target="_blank" rel="noreferrer" className="font-semibold underline">
                      اربط درايف عشان ترفع الملفات
                    </a>
                    . الطلب هيتسجل عادي من غير الملفات لحد ما تربطه.
                  </>
                ) : (
                  "جوجل درايف مش مربوط، فالملفات مش هتترفع. قول لصاحب المعمل يربطه من الإعدادات."
                )}
              </p>
            ) : null}
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addFiles(e.dataTransfer.files);
              }}
              className="group flex cursor-pointer flex-col items-center justify-center rounded-xl bg-h-f1f3ff p-4 text-center shadow-sm transition-colors hover:bg-h-e9edff"
            >
              <span className="mb-2 flex size-10 items-center justify-center rounded-full bg-h-dbe2f9 text-brand transition-transform group-hover:scale-110">
                <CloudUpload size={22} />
              </span>
              <span className="text-sm font-semibold">اسحب صور الحالة أو ملفات المسح الرقمي هنا</span>
              <span className="mt-0.5 text-[11px] text-muted">
                بتترفع على جوجل درايف بتاع المعمل. STL وPLY وOBJ والصور وPDF، لحد 15 ميجا للملف و10 ملفات.
              </span>
              <input
                ref={fileInput}
                type="file"
                name="files"
                multiple
                accept="image/*,.stl,.ply,.obj,.zip,.pdf"
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                }}
              />
            </label>
            <ErrorText>{errors.files}</ErrorText>
            {files.length ? (
              <ul className="mt-2 space-y-2">
                {files.map((file, index) => (
                  <li
                    key={`${file.name}-${index}`}
                    className="flex items-center justify-between rounded-lg bg-h-e9edff p-2.5 shadow-sm"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded bg-brand text-white">
                        <Box size={18} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold" dir="ltr">
                          {file.name}
                        </span>
                        <span className="block text-[11px] text-muted">
                          {(file.size / 1024 / 1024).toFixed(1)} ميجابايت
                        </span>
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeFile(index)}
                      aria-label={`حذف ${file.name}`}
                      title="حذف الملف"
                      className="rounded p-1 text-danger hover:bg-h-fef3f2"
                    >
                      <Trash2 size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <label className="flex cursor-pointer items-center gap-3 rounded-lg bg-h-c3e7e4/30 p-3 transition-colors hover:bg-h-c3e7e4/50">
            <input
              type="checkbox"
              name="whatsapp"
              checked={whatsapp}
              onChange={(e) => setWhatsapp(e.target.checked)}
              className="size-4 cursor-pointer accent-brand"
            />
            <MessageCircle size={20} className="shrink-0 text-h-25d366" />
            <span className="text-sm font-medium">
              إرسال تأكيد الاستلام وتفاصيل الطلب على واتساب الدكتور فور الحفظ
            </span>
          </label>
        </Card>

        {/* ----- المجسم ----- */}
        <div className="min-w-0 space-y-4 xl:col-span-7">
          <Card className="min-w-0 overflow-hidden p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-lg bg-brand text-white">
                  <Smile size={20} />
                </span>
                <div>
                  <h2 className="text-base font-semibold">رسمة الأسنان</h2>
                  <p className="text-[11px] text-muted">
                    نظام الترقيم الدولي FDI • انقر لتحديد أو إلغاء تحديد الأسنان المستهدفة
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-[12px] font-medium">
                <button
                  type="button"
                  onClick={() => setTeeth((current) => normalizeTeeth([...current, ...teethOfJaw("upper")]))}
                  className="rounded-md bg-h-e9edff px-2.5 py-1 hover:bg-h-e0e8ff"
                >
                  الفك العلوي كله
                </button>
                <button
                  type="button"
                  onClick={() => setTeeth((current) => normalizeTeeth([...current, ...teethOfJaw("lower")]))}
                  className="rounded-md bg-h-e9edff px-2.5 py-1 hover:bg-h-e0e8ff"
                >
                  الفك السفلي كله
                </button>
                <button
                  type="button"
                  onClick={() => setTeeth([])}
                  className="flex items-center gap-1 rounded-md bg-h-e9edff px-2.5 py-1 text-muted hover:bg-h-ffdad6 hover:text-danger"
                >
                  <RotateCcw size={14} />
                  مسح
                </button>
              </div>
            </div>

            <ToothChart editable value={teeth} onChange={setTeeth} selectedFill={shadeInfo?.color} />
            {errors.teeth ? <p className="mt-2 text-[13px] text-danger">{errors.teeth}</p> : null}

            <div className="mt-4 flex flex-col items-center justify-between gap-3 rounded-xl bg-h-f1f3ff p-3.5 shadow-sm sm:flex-row">
              <div className="flex items-center gap-2">
                <span className="rounded bg-h-c3e7e4 p-1.5 text-h-486867">
                  <ListChecks size={18} />
                </span>
                <div>
                  <p className="text-sm font-bold">
                    {teeth.length ? (
                      <>
                        الأسنان المختارة:{" "}
                        <span dir="ltr">{[...teeth].sort((a, b) => Number(a) - Number(b)).join("، ")}</span>{" "}
                        <span className="font-medium text-muted">({formatCount(teeth.length, NOUNS.unit)})</span>
                      </>
                    ) : (
                      "لسه ما حددتش أسنان (دوس على السنة المطلوبة)"
                    )}
                  </p>
                  <p className="text-[11px] text-muted">
                    العدد الإجمالي: {formatCount(teeth.length, NOUNS.unit)}
                    {teeth.length ? (
                      <>
                        {" • "}Universal: <span dir="ltr">{formatTeethUniversal(teeth)}</span>
                      </>
                    ) : null}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-4 text-[11px] text-muted">
                <span className="flex items-center gap-1.5">
                  <span
                    className="size-3 rounded-full border-2 border-brand"
                    style={{ background: shadeInfo?.color ?? "#0F6E6B" }}
                  />
                  {shadeInfo ? `مختارة (لون ${shade})` : "مختارة للتركيب"}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-3 rounded border border-dashed border-brand bg-h-cfe8e6" />
                  جسر (Bridge)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-3 rounded-full border border-h-d8d0c0 bg-h-fbf8f2" />
                  سليمة / طبيعية
                </span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { label: "المادة الخام (Substrate)", value: material },
                { label: "خط التراجع (Margin)", value: margin },
                { label: "الملمس السطحي (Finish)", value: finish },
              ].map((spec) => (
                <div key={spec.label} className="flex flex-col gap-0.5 rounded-lg bg-h-e9edff p-3">
                  <span className="text-[11px] text-h-6e7978">{spec.label}</span>
                  <span className={clsx("text-sm font-semibold", !spec.value && "text-muted")} dir="auto">
                    {spec.value || "—"}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {state?.error || Object.keys(errors).length > 0 ? (
        <p
          ref={formErrorRef}
          role="alert"
          className="mt-6 rounded-lg border border-h-fda29b bg-h-fef3f2 px-3 py-2 text-sm text-danger"
        >
          {state?.error ?? `كمّل البيانات المطلوبة قبل التسجيل. ${Object.values(errors).join(" ")}`}
        </p>
      ) : null}

      <div className="sticky bottom-0 -mx-4 mt-6 flex items-center justify-between gap-3 bg-h-ffffff/95 px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.05)] backdrop-blur-md md:-mx-6 md:px-6 lg:-mx-8 lg:px-8">
        <span className="hidden items-center gap-2 text-[13px] text-muted md:flex">
          <span className={clsx("size-2 rounded-full", ready ? "animate-pulse bg-brand" : "bg-h-d0d5dd")} />
          {ready
            ? `جاهز للتسجيل: ${formatCount(teeth.length, NOUNS.unit)}${dueDays !== null && dueDays > 0 ? `، تسليم بعد ${formatCount(dueDays, NOUNS.day)}` : dueDays === 0 ? "، تسليم النهارده" : ""}`
            : "كمّل الخانات المطلوبة (*) وحدد الأسنان على الرسمة"}
        </span>
        <div className="flex items-center gap-2">
          <Link href="/orders" className={buttonClass("secondary")}>
            إلغاء
          </Link>
          <button type="submit" disabled={pending} className={buttonClass("primary")}>
            {pending ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                جاري تسجيل الطلب...
              </>
            ) : (
              <>
                <CheckCircle2 size={18} />
                تسجيل الطلب والبدء بالتشغيل
              </>
            )}
          </button>
        </div>
      </div>

      {/* من غير blur يغطي الصفحة: شريط صغير والزرار بيلف، والطلب بيفتح على طول بعد التسجيل.
          الملفات بتكمّل رفع على السيرفر بعد ما الصفحة تفتح. */}
      {pending ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4"
        >
          <div className="flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-white shadow-lg">
            <Loader2 size={16} className="animate-spin" />
            {files.length > 0 ? `بنسجل الطلب ونبعت ${formatCount(files.length, NOUNS.file)}...` : "بنسجل الطلب..."}
          </div>
        </div>
      ) : null}
    </form>
  );
}

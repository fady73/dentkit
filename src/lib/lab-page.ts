// صفحة المعمل العامة /l/[slug]: الرابط، الألوان، الخدمات، أسئلة الفورم، والتحقق من طلب الدكتور.
// الملف ده بيشتغل في المتصفح والسيرفر (من غير أي استيراد سيرفر). التحقق النهائي في submit_lab_page_request (044).

import { isShade } from "@/lib/domain/catalog";
import { addDays, isValidIsoDate } from "@/lib/domain/dates";
import { canonicalMobile, isEgyptianMobile, normalizeDigits } from "@/lib/domain/phone";
import { isValidFdi, normalizeTeeth } from "@/lib/domain/teeth";

// ============ الرابط ============

// لازم تطابق public.is_reserved_slug في migration 044 (فيه test بيتأكد)
export const RESERVED_SLUGS = [
  "admin", "api", "login", "signup", "register", "d", "l", "send", "track", "portal",
  "support", "suspended", "no-lab", "settings", "today", "orders", "doctors", "accounts",
  "receivables", "reports", "subscription", "users", "requests", "auth", "forgot", "reset",
  "privacy", "terms", "data-deletion", "www", "app", "dentkit", "help", "icon", "manifest",
  "sitemap", "robots", "static", "public", "null", "undefined", "preview", "profile", "payments",
] as const;

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SLUG_MIN = 3;
export const SLUG_MAX = 40;

export function normalizeSlugInput(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}

export function slugError(slug: string): string | null {
  if (slug.length < SLUG_MIN || slug.length > SLUG_MAX) return `الرابط من ${SLUG_MIN} لـ ${SLUG_MAX} حرف.`;
  if (!SLUG_PATTERN.test(slug)) return "حروف إنجليزي صغيرة وأرقام وشرطة (-) في النص بس، من غير شرطتين ورا بعض.";
  if ((RESERVED_SLUGS as readonly string[]).includes(slug)) return "الاسم ده محجوز، اختار اسم تاني.";
  return null;
}

// ============ مواعيد الشغل ============

// الأسبوع المصري بيبدأ السبت
export const DAY_NAMES = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"] as const;

export type WorkingDay = { closed: boolean; open: string; close: string };
export type WorkingHours = WorkingDay[];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function defaultWorkingHours(): WorkingHours {
  return DAY_NAMES.map((_, index) => ({ closed: index === 6, open: "10:00", close: "22:00" }));
}

export function isTime(value: unknown): value is string {
  return typeof value === "string" && TIME.test(value);
}

// بيرجّع مواعيد نضيفة (7 أيام) أو null لو الشكل غلط
export function parseWorkingHours(value: unknown): WorkingHours | null {
  if (!Array.isArray(value) || value.length !== 7) return null;
  const days: WorkingHours = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") return null;
    const day = raw as Record<string, unknown>;
    const closed = day.closed === true;
    if (!closed && (!isTime(day.open) || !isTime(day.close) || day.open >= day.close)) return null;
    days.push({ closed, open: isTime(day.open) ? day.open : "10:00", close: isTime(day.close) ? day.close : "22:00" });
  }
  return days;
}

export function formatTime12(value: string): string {
  const [h, m] = value.split(":").map(Number);
  const suffix = h >= 12 ? "م" : "ص";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hour}:${String(m).padStart(2, "0")} ${suffix}` : `${hour} ${suffix}`;
}

/** اليوم (0 = السبت) والدقيقة الحالية بتوقيت القاهرة */
export function cairoClock(now: Date = new Date()): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Cairo",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekdays = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"];
  const day = Math.max(0, weekdays.indexOf(get("weekday")));
  return { day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

function toMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

/** المعمل فاتح دلوقتي؟ + نص قصير للهيدر */
export function openState(hours: WorkingHours, now: Date = new Date()): { day: number; open: boolean; label: string } {
  const { day, minutes } = cairoClock(now);
  const today = hours[day];
  if (today && !today.closed && minutes >= toMinutes(today.open) && minutes < toMinutes(today.close)) {
    return { day, open: true, label: `فاتح دلوقتي لحد ${formatTime12(today.close)}` };
  }
  if (today && !today.closed && minutes < toMinutes(today.open)) {
    return { day, open: false, label: `بيفتح النهارده ${formatTime12(today.open)}` };
  }
  for (let step = 1; step <= 7; step += 1) {
    const index = (day + step) % 7;
    const next = hours[index];
    if (next && !next.closed) {
      return { day, open: false, label: `مقفول دلوقتي · بيفتح ${step === 1 ? "بكرة" : DAY_NAMES[index]} ${formatTime12(next.open)}` };
    }
  }
  return { day, open: false, label: "مقفول دلوقتي" };
}

// ============ الألوان ============

export type LabPageTheme = {
  name: string;
  /** تدرّج الهيدر */
  from: string;
  via: string;
  to: string;
  /** لون الأزرار والعناصر الأساسية */
  accent: string;
  accentHover: string;
  /** خلفية فاتحة من نفس اللون */
  soft: string;
};

export const LAB_PAGE_THEMES = {
  teal: { name: "تركواز", from: "#062f2e", via: "#0f6e6b", to: "#3fb8af", accent: "#0f6e6b", accentHover: "#0b5553", soft: "#e8f5f4" },
  ocean: { name: "أزرق", from: "#0a1a3f", via: "#1d4ed8", to: "#60a5fa", accent: "#1d4ed8", accentHover: "#1e40af", soft: "#eef4ff" },
  violet: { name: "بنفسجي", from: "#22104d", via: "#6d28d9", to: "#a78bfa", accent: "#6d28d9", accentHover: "#5b21b6", soft: "#f3efff" },
  rose: { name: "وردي", from: "#3d0716", via: "#be123c", to: "#fb7185", accent: "#be123c", accentHover: "#9f1239", soft: "#fff1f3" },
  amber: { name: "دهبي", from: "#3a1803", via: "#b45309", to: "#f5b041", accent: "#b45309", accentHover: "#92400e", soft: "#fff6e8" },
  slate: { name: "كحلي", from: "#0b1220", via: "#1e293b", to: "#64748b", accent: "#1e293b", accentHover: "#0f172a", soft: "#f1f5f9" },
} as const satisfies Record<string, LabPageTheme>;

export type ThemeKey = keyof typeof LAB_PAGE_THEMES;
export const THEME_KEYS = Object.keys(LAB_PAGE_THEMES) as ThemeKey[];

export function isThemeKey(value: unknown): value is ThemeKey {
  return typeof value === "string" && value in LAB_PAGE_THEMES;
}

/** متغيرات CSS للصفحة: ألوان الثيم + لون الـ brand للمكوّنات المشتركة (رفع الصور والمجسم) */
export function themeVars(key: ThemeKey): Record<string, string> {
  const theme = LAB_PAGE_THEMES[key];
  return {
    "--lp-from": theme.from,
    "--lp-via": theme.via,
    "--lp-to": theme.to,
    "--lp-accent": theme.accent,
    "--lp-accent-hover": theme.accentHover,
    "--lp-soft": theme.soft,
    "--lp-ring": `${theme.accent}26`,
    "--lp-border": `${theme.accent}33`,
    "--color-brand": theme.accent,
    "--color-brand-active": theme.accentHover,
    "--color-h-eef6f5": theme.soft,
    "--color-h-e6f4f3": theme.soft,
  };
}

// ============ الخدمات وأسئلة الفورم ============

export const MAX_SERVICES = 30;
export const MAX_FIELDS = 8;
export const MAX_FIELD_OPTIONS = 10;

/** خدمة في إعدادات المالك (السعر بيظهر للدكتور بس لو showPrice) */
export type LabPageService = { id: string; name: string; note: string; priceFrom: number | null; showPrice: boolean };
export type LabPageFieldType = "text" | "choice";
export type LabPageField = { id: string; label: string; type: LabPageFieldType; options: string[]; required: boolean };
/** الخانات الأساسية اللي المعمل يقدر يخفيها من فورم الدكتور */
export type LabPageForm = { patient: boolean; teeth: boolean; shade: boolean; dueDate: boolean; photos: boolean };

export const DEFAULT_FORM: LabPageForm = { patient: true, teeth: true, shade: true, dueDate: true, photos: true };

export const FORM_OPTION_LABELS: Record<keyof LabPageForm, { label: string; hint: string }> = {
  patient: { label: "اسم المريض وسنّه", hint: "اختياري للدكتور" },
  teeth: { label: "خريطة الأسنان", hint: "إجباري: الدكتور لازم يحدد السنة من رسمة الأسنان، ومينفعش تتخفى" },
  shade: { label: "اللون", hint: "درجات VITA" },
  dueDate: { label: "ميعاد التسليم المطلوب", hint: "من النهارده لحد سنة" },
  photos: { label: "صور الحالة", hint: "بتتصغّر تلقائي قبل الرفع" },
};

// خدمات افتراضية لأي معمل جديد. المالك يعدّلها أو يمسحها.
export const DEFAULT_SERVICES: readonly { name: string; note: string }[] = [
  { name: "تاج زيركون", note: "زيركون مونوليثك أو ملتي لاير" },
  { name: "تاج بورسلين على معدن", note: "PFM" },
  { name: "إيماكس / فينير", note: "E.max و فينير تجميلي" },
  { name: "كوبري", note: "زيركون أو PFM" },
  { name: "تركيبات على زرعات", note: "تيجان وأباتمنت" },
  { name: "طقم كامل", note: "أكريل" },
  { name: "طقم جزئي", note: "كروم كوبالت أو فليكسبل" },
  { name: "أجهزة تقويم", note: "ريتينر وأجهزة متحركة" },
  { name: "تيجان مؤقتة", note: "PMMA" },
  { name: "نايت جارد", note: "واقي أسنان" },
];

export function newId(prefix: string): string {
  return `${prefix}${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

export function defaultServices(): LabPageService[] {
  return DEFAULT_SERVICES.map((item, index) => ({
    id: `s${index + 1}`,
    name: item.name,
    note: item.note,
    priceFrom: null,
    showPrice: false,
  }));
}

const ID = /^[A-Za-z0-9_-]{1,24}$/;

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function cleanPrice(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(normalizeDigits(value)) : NaN;
  if (!Number.isFinite(number) || number < 0 || number > 1_000_000) return null;
  return Math.round(number);
}

/** خدمات المالك من الـ JSON (DB أو الفورم): بيشيل الفاضي والمكرر وبيقص الطول */
export function parseServices(value: unknown): LabPageService[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: LabPageService[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === "string" && ID.test(item.id) ? item.id : null;
    const name = cleanText(item.name, 60);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const priceFrom = cleanPrice(item.price_from ?? item.priceFrom);
    const showPrice = (item.show_price ?? item.showPrice) === true && priceFrom !== null;
    result.push({ id, name, note: cleanText(item.note, 80), priceFrom, showPrice });
    if (result.length >= MAX_SERVICES) break;
  }
  return result;
}

export function servicesToJson(services: readonly LabPageService[]) {
  return services.map((service) => ({
    id: service.id,
    name: service.name,
    note: service.note || null,
    price_from: service.priceFrom,
    show_price: service.showPrice && service.priceFrom !== null,
  }));
}

export function parseFields(value: unknown): LabPageField[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: LabPageField[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === "string" && ID.test(item.id) ? item.id : null;
    const label = cleanText(item.label, 80);
    if (!id || !label || seen.has(id)) continue;
    const type: LabPageFieldType = item.type === "choice" ? "choice" : "text";
    const options =
      type === "choice" && Array.isArray(item.options)
        ? [...new Set(item.options.map((option) => cleanText(option, 40)).filter(Boolean))].slice(0, MAX_FIELD_OPTIONS)
        : [];
    // سؤال اختيار من غير اختيارات مالوش لازمة
    if (type === "choice" && options.length < 2) continue;
    seen.add(id);
    result.push({ id, label, type, options, required: item.required === true });
    if (result.length >= MAX_FIELDS) break;
  }
  return result;
}

export function fieldsToJson(fields: readonly LabPageField[]) {
  return fields.map((field) => ({
    id: field.id,
    label: field.label,
    type: field.type,
    options: field.type === "choice" ? field.options : [],
    required: field.required,
  }));
}

export function parseForm(value: unknown): LabPageForm {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const flag = (key: string, fallback: boolean) => (typeof raw[key] === "boolean" ? (raw[key] as boolean) : fallback);
  return {
    patient: flag("patient", DEFAULT_FORM.patient),
    // الأسنان إجبارية دايمًا: أي إعداد قديم كان مخفيها بيتتجاهل
    teeth: true,
    shade: flag("shade", DEFAULT_FORM.shade),
    dueDate: flag("due_date", DEFAULT_FORM.dueDate),
    photos: flag("photos", DEFAULT_FORM.photos),
  };
}

export function formToJson(form: LabPageForm) {
  return { patient: form.patient, teeth: true, shade: form.shade, due_date: form.dueDate, photos: form.photos };
}

// ============ إعدادات المالك ============

export const PAGE_TEXT_LIMITS = { tagline: 90, description: 600, address: 200, message: 300 } as const;

export type LabPageSettings = {
  isPublished: boolean;
  acceptRequests: boolean;
  slug: string;
  tagline: string;
  description: string;
  theme: ThemeKey;
  logoPath: string | null;
  phone: string;
  whatsapp: string;
  address: string;
  showHours: boolean;
  hours: WorkingHours;
  services: LabPageService[];
  fields: LabPageField[];
  form: LabPageForm;
  intro: string;
  thankYou: string;
};

/** اقتراح رابط من اسم المعمل لو مكتوب إنجليزي، وإلا lab-xxxx */
export function suggestSlug(name: string, seed: string): string {
  const latin = name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, SLUG_MAX);
  if (latin.length >= SLUG_MIN && !slugError(latin)) return latin;
  return `lab-${seed.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 6) || "page"}`;
}

/** صف lab_public_pages (أو null لو لسه مفيش) → حالة المحرر */
export function settingsFromRow(
  row: Record<string, unknown> | null,
  lab: { id: string; name: string; phone: string | null; address: string | null },
): LabPageSettings {
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const hours = parseWorkingHours(row?.working_hours);
  const services = row ? parseServices(row.services) : defaultServices();
  return {
    isPublished: row?.is_published === true,
    acceptRequests: row ? row.accept_requests === true : true,
    slug: typeof row?.slug === "string" ? row.slug : suggestSlug(lab.name, lab.id),
    tagline: text(row?.tagline),
    description: text(row?.description),
    theme: isThemeKey(row?.theme) ? row.theme : "teal",
    logoPath: typeof row?.logo_path === "string" ? row.logo_path : null,
    phone: row ? text(row.phone) : (lab.phone ?? ""),
    whatsapp: row ? text(row.whatsapp_phone) : isEgyptianMobile(lab.phone ?? "") ? canonicalMobile(lab.phone ?? "") : "",
    address: row ? text(row.address) : (lab.address ?? ""),
    showHours: hours !== null,
    hours: hours ?? defaultWorkingHours(),
    services,
    fields: parseFields(row?.custom_fields),
    form: parseForm(row?.form_options),
    intro: text(row?.intro_message),
    thankYou: text(row?.thank_you_message),
  };
}

export type LabPageRow = {
  slug: string;
  is_published: boolean;
  accept_requests: boolean;
  tagline: string | null;
  description: string | null;
  theme: ThemeKey;
  phone: string | null;
  whatsapp_phone: string | null;
  address: string | null;
  working_hours: WorkingHours | null;
  services: ReturnType<typeof servicesToJson>;
  custom_fields: ReturnType<typeof fieldsToJson>;
  form_options: ReturnType<typeof formToJson>;
  intro_message: string | null;
  thank_you_message: string | null;
};

/** تحقق إعدادات المالك قبل الحفظ (نفس قيود الجدول في 044). اللوجو بيتحفظ لوحده. */
export function validateLabPageSettings(
  value: unknown,
): { ok: true; row: LabPageRow } | { ok: false; errors: Record<string, string> } {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const errors: Record<string, string> = {};
  const text = (item: unknown, max: number) => (typeof item === "string" ? item.trim() : "").slice(0, max + 1);
  const multiline = (item: unknown, max: number) =>
    (typeof item === "string" ? item.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() : "").slice(0, max + 1);

  const slug = normalizeSlugInput(typeof raw.slug === "string" ? raw.slug : "");
  const slugProblem = slugError(slug);
  if (slugProblem) errors.slug = slugProblem;

  const tagline = text(raw.tagline, PAGE_TEXT_LIMITS.tagline);
  if (tagline.length > PAGE_TEXT_LIMITS.tagline) errors.tagline = `الجملة التعريفية لحد ${PAGE_TEXT_LIMITS.tagline} حرف.`;
  const description = multiline(raw.description, PAGE_TEXT_LIMITS.description);
  if (description.length > PAGE_TEXT_LIMITS.description) errors.description = `النبذة لحد ${PAGE_TEXT_LIMITS.description} حرف.`;
  const address = text(raw.address, PAGE_TEXT_LIMITS.address);
  if (address.length > PAGE_TEXT_LIMITS.address) errors.address = `العنوان لحد ${PAGE_TEXT_LIMITS.address} حرف.`;

  const phone = normalizeDigits(typeof raw.phone === "string" ? raw.phone : "").replace(/[\s-]/g, "");
  if (phone && !/^0[0-9]{8,10}$/.test(phone)) errors.phone = "رقم تليفون مصري يبدأ بـ 0 (أرضي أو موبايل).";
  const whatsappRaw = typeof raw.whatsapp === "string" ? raw.whatsapp : "";
  const whatsapp = whatsappRaw.trim() ? (isEgyptianMobile(whatsappRaw) ? canonicalMobile(whatsappRaw) : null) : "";
  if (whatsapp === null) errors.whatsapp = "رقم واتساب لازم يكون موبايل مصري (01xxxxxxxxx).";

  let hours: WorkingHours | null = null;
  if (raw.showHours === true) {
    hours = parseWorkingHours(raw.hours);
    if (!hours) errors.hours = "راجع المواعيد: ميعاد الفتح لازم يكون قبل القفل.";
  }

  const services = parseServices(raw.services);
  const fields = parseFields(raw.fields);
  const formRaw = raw.form && typeof raw.form === "object" ? (raw.form as Record<string, unknown>) : {};
  const form: LabPageForm = {
    patient: formRaw.patient !== false,
    teeth: true, // إجباري ومش بيتخفى
    shade: formRaw.shade !== false,
    dueDate: formRaw.dueDate !== false,
    photos: formRaw.photos !== false,
  };
  const acceptRequests = raw.acceptRequests === true;
  if (acceptRequests && services.length === 0) errors.services = "ضيف خدمة واحدة على الأقل عشان الدكاترة يقدروا يطلبوا.";

  const intro = multiline(raw.intro, PAGE_TEXT_LIMITS.message);
  const thankYou = multiline(raw.thankYou, PAGE_TEXT_LIMITS.message);
  if (intro.length > PAGE_TEXT_LIMITS.message) errors.intro = `الرسالة لحد ${PAGE_TEXT_LIMITS.message} حرف.`;
  if (thankYou.length > PAGE_TEXT_LIMITS.message) errors.thankYou = `الرسالة لحد ${PAGE_TEXT_LIMITS.message} حرف.`;

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    row: {
      slug,
      is_published: raw.isPublished === true,
      accept_requests: acceptRequests,
      tagline: tagline || null,
      description: description || null,
      theme: isThemeKey(raw.theme) ? raw.theme : "teal",
      phone: phone || null,
      whatsapp_phone: whatsapp || null,
      address: address || null,
      working_hours: hours,
      services: servicesToJson(services),
      custom_fields: fieldsToJson(fields),
      form_options: formToJson(form),
      intro_message: intro || null,
      thank_you_message: thankYou || null,
    },
  };
}

/** حالة المحرر → شكل الصفحة العامة (للمعاينة الحيّة) */
export function settingsToPublicPage(
  settings: LabPageSettings,
  lab: { name: string; city: string | null; governorate: string | null },
  logoUrl: string | null,
): PublicLabPage {
  const services = settings.services
    .filter((service) => service.name.trim())
    .map((service) => ({
      id: service.id,
      name: service.name.trim(),
      note: service.note.trim() || null,
      priceFrom: service.showPrice ? service.priceFrom : null,
    }));
  return {
    slug: settings.slug,
    name: lab.name,
    tagline: settings.tagline.trim() || null,
    description: settings.description.trim() || null,
    city: lab.city,
    governorate: lab.governorate,
    address: settings.address.trim() || null,
    phone: settings.phone.trim() || null,
    whatsapp: isEgyptianMobile(settings.whatsapp) ? canonicalMobile(settings.whatsapp) : null,
    hours: settings.showHours ? parseWorkingHours(settings.hours) : null,
    theme: settings.theme,
    logoUrl,
    services,
    fields: parseFields(fieldsToJson(settings.fields)),
    form: settings.form,
    intro: settings.intro.trim() || null,
    thankYou: settings.thankYou.trim() || null,
    canRequest: settings.acceptRequests && services.length > 0,
  };
}

// ============ الصفحة العامة (اللي الدكتور بيشوفها) ============

export type PublicService = { id: string; name: string; note: string | null; priceFrom: number | null };

export type PublicLabPage = {
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  city: string | null;
  governorate: string | null;
  address: string | null;
  phone: string | null;
  whatsapp: string | null;
  hours: WorkingHours | null;
  theme: ThemeKey;
  logoUrl: string | null;
  services: PublicService[];
  fields: LabPageField[];
  form: LabPageForm;
  intro: string | null;
  thankYou: string | null;
  canRequest: boolean;
};

export const LOGO_BUCKET = "lab-page-assets";

export function logoUrlFor(path: string | null | undefined, supabaseUrl: string | undefined): string | null {
  if (!path || !supabaseUrl) return null;
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${LOGO_BUCKET}/${path}`;
}

function optional(value: unknown, max: number): string | null {
  const text = typeof value === "string" ? value.trim().slice(0, max) : "";
  return text || null;
}

/** الرد بتاع get_public_lab_page → شكل نضيف. null لو مش صفحة */
export function parsePublicLabPage(value: unknown, supabaseUrl?: string): PublicLabPage | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.slug !== "string" || typeof raw.name !== "string") return null;
  const services: PublicService[] = Array.isArray(raw.services)
    ? raw.services
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
        .map((item) => ({
          id: String(item.id ?? ""),
          name: cleanText(item.name, 60),
          note: optional(item.note, 80),
          priceFrom: cleanPrice(item.price_from),
        }))
        .filter((item) => item.id && item.name)
    : [];
  return {
    slug: raw.slug,
    name: raw.name,
    tagline: optional(raw.tagline, 90),
    description: optional(raw.description, 600),
    city: optional(raw.city, 60),
    governorate: optional(raw.governorate, 60),
    address: optional(raw.address, 200),
    phone: optional(raw.phone, 20),
    whatsapp: optional(raw.whatsapp, 20),
    hours: parseWorkingHours(raw.hours),
    theme: isThemeKey(raw.theme) ? raw.theme : "teal",
    logoUrl: logoUrlFor(typeof raw.logo_path === "string" ? raw.logo_path : null, supabaseUrl),
    services,
    fields: parseFields(raw.fields),
    form: parseForm(raw.form),
    intro: optional(raw.intro, 300),
    thankYou: optional(raw.thank_you, 300),
    canRequest: raw.can_request === true && services.length > 0,
  };
}

export function formatStartPrice(value: number): string {
  return `ابتداءً من ${value.toLocaleString("en-US")} ج`;
}

// ============ طلب الدكتور ============

export const REQUEST_LIMITS = {
  doctorName: 80,
  clinic: 80,
  patient: 80,
  notes: 1000,
  answer: 300,
  services: 10,
} as const;

export const TEETH_REQUIRED_MESSAGE = "لازم تختار السنة (أو الأسنان) من رسمة الأسنان عشان المعمل يعرف الشغل على أنهي سنة.";

export type RequestInput = {
  doctorName: string;
  doctorPhone: string;
  clinic: string;
  patientName: string;
  patientAge: string;
  services: string[];
  teeth: string[];
  shade: string;
  dueDate: string;
  notes: string;
  answers: Record<string, string>;
};

/** اللي جاي من المتصفح مش مضمون: نحوّله لـ RequestInput سليم قبل validateRequest */
export function coerceRequestInput(value: unknown): RequestInput {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const text = (item: unknown, max = 2000) => (typeof item === "string" ? item.slice(0, max) : "");
  const list = (item: unknown, max: number) =>
    Array.isArray(item) ? item.filter((entry): entry is string => typeof entry === "string").slice(0, max).map((entry) => entry.slice(0, 40)) : [];
  const answers: Record<string, string> = {};
  if (raw.answers && typeof raw.answers === "object" && !Array.isArray(raw.answers)) {
    for (const [key, answer] of Object.entries(raw.answers as Record<string, unknown>).slice(0, MAX_FIELDS * 2)) {
      if (typeof answer === "string") answers[key.slice(0, 40)] = answer.slice(0, 1000);
    }
  }
  return {
    doctorName: text(raw.doctorName, 200),
    doctorPhone: text(raw.doctorPhone, 40),
    clinic: text(raw.clinic, 200),
    patientName: text(raw.patientName, 200),
    patientAge: text(raw.patientAge, 10),
    services: list(raw.services, MAX_SERVICES),
    teeth: list(raw.teeth, 32),
    shade: text(raw.shade, 40),
    dueDate: text(raw.dueDate, 20),
    notes: text(raw.notes, 3000),
    answers,
  };
}

export type RequestPayload = {
  doctor_name: string;
  doctor_phone: string;
  clinic_name: string | null;
  patient_name: string;
  patient_age: number | null;
  services: string[];
  teeth: string[];
  shade: string;
  due_date: string | null;
  notes: string | null;
  answers: { id: string; value: string }[];
};

export type RequestValidation = { ok: true; payload: RequestPayload } | { ok: false; fieldErrors: Record<string, string> };

/** نفس قواعد submit_lab_page_request: بيرجّع الـ payload اللي بيتبعت للـ RPC، أو أخطاء لكل خانة */
export function validateRequest(
  input: RequestInput,
  page: Pick<PublicLabPage, "services" | "fields" | "form">,
  today: string,
): RequestValidation {
  const errors: Record<string, string> = {};
  const doctorName = input.doctorName.replace(/\s+/g, " ").trim();
  if (doctorName.length < 2 || doctorName.length > REQUEST_LIMITS.doctorName) errors.doctor_name = "اكتب اسمك (حرفين على الأقل).";
  if (!isEgyptianMobile(input.doctorPhone)) errors.doctor_phone = "اكتب موبايل مصري صحيح (01xxxxxxxxx).";
  const clinic = input.clinic.trim();
  if (clinic.length > REQUEST_LIMITS.clinic) errors.clinic_name = "اسم العيادة طويل.";

  // اسم المريض مطلوب دايمًا في طلبات صفحة المعمل، حتى لو إعداد قديم كان مخفي بيانات المريض.
  const patient = input.patientName.replace(/\s+/g, " ").trim();
  if (!patient) errors.patient_name = "اكتب اسم المريض.";
  else if (patient.length > REQUEST_LIMITS.patient) errors.patient_name = "اسم المريض طويل.";
  let age: number | null = null;
  const ageText = page.form.patient ? normalizeDigits(input.patientAge) : "";
  if (ageText) {
    age = /^\d{1,3}$/.test(ageText) ? Number(ageText) : NaN;
    if (!Number.isFinite(age) || age > 120) errors.patient_age = "السن من 0 لـ 120.";
  }

  const validIds = new Set(page.services.map((service) => service.id));
  const services = [...new Set(input.services)].filter((id) => validIds.has(id));
  if (services.length === 0) errors.services = "اختار المطلوب (خدمة واحدة على الأقل).";
  else if (services.length > REQUEST_LIMITS.services) errors.services = `أقصى حاجة ${REQUEST_LIMITS.services} خدمات.`;

  // الأسنان إجبارية دايمًا (حتى لو إعداد الصفحة القديم كان مخفيها)
  const teeth = normalizeTeeth(input.teeth);
  if (input.teeth.some((tooth) => !isValidFdi(tooth))) errors.teeth = "فيه سنة مش صحيحة في الاختيار. حدّث الصفحة وجرّب تاني.";
  else if (teeth.length === 0) errors.teeth = TEETH_REQUIRED_MESSAGE;

  const shade = page.form.shade && input.shade ? input.shade : "غير محدد";
  if (!isShade(shade)) errors.shade = "اختار اللون من القائمة.";

  const dueDate = page.form.dueDate ? input.dueDate.trim() : "";
  if (dueDate && (!isValidIsoDate(dueDate) || dueDate < today || dueDate > addDays(today, 365))) {
    errors.due_date = "اختار ميعاد من النهارده لحد سنة.";
  }

  const notes = input.notes.trim();
  if (notes.length > REQUEST_LIMITS.notes) errors.notes = `الملاحظات لحد ${REQUEST_LIMITS.notes} حرف.`;

  const answers: { id: string; value: string }[] = [];
  for (const field of page.fields) {
    const value = (input.answers[field.id] ?? "").trim();
    if (!value) {
      if (field.required) errors[`field_${field.id}`] = field.type === "choice" ? "اختار إجابة." : "السؤال ده مطلوب.";
      continue;
    }
    if (value.length > REQUEST_LIMITS.answer) errors[`field_${field.id}`] = `الإجابة لحد ${REQUEST_LIMITS.answer} حرف.`;
    else if (field.type === "choice" && !field.options.includes(value)) errors[`field_${field.id}`] = "اختار من الاختيارات.";
    else answers.push({ id: field.id, value });
  }

  if (Object.keys(errors).length) return { ok: false, fieldErrors: errors };
  return {
    ok: true,
    payload: {
      doctor_name: doctorName,
      doctor_phone: canonicalMobile(input.doctorPhone),
      clinic_name: clinic || null,
      patient_name: patient,
      patient_age: age,
      services,
      teeth,
      shade,
      due_date: dueDate || null,
      notes: notes || null,
      answers,
    },
  };
}

// رسايل أخطاء الـ RPC للدكتور
export const SUBMIT_ERRORS: Record<string, string> = {
  requests_closed: "المعمل مش بيستقبل طلبات من الصفحة دلوقتي. كلّمه على الواتساب.",
  bad_service: "الخدمة اللي اخترتها مبقتش متاحة. حدّث الصفحة واختار تاني.",
  missing_answer: "فيه سؤال مطلوب لسه ما اتجاوبش.",
  bad_answer: "فيه إجابة مش من الاختيارات. حدّث الصفحة وجرّب تاني.",
  bad_teeth: "فيه سنة مش صحيحة في الاختيار.",
  bad_due_date: "ميعاد التسليم لازم يكون من النهارده لحد سنة.",
  bad_doctor_name: "اكتب اسمك.",
  bad_doctor_phone: "اكتب موبايل مصري صحيح.",
  bad_patient_age: "سن المريض مش صحيح.",
  rate_limited: "بعتّ طلبات كتير ورا بعض. استنى شوية وجرّب تاني، أو كلّم المعمل على الواتساب.",
  lab_full: "المعمل عنده طلبات كتير مستنية مراجعة دلوقتي. جرّب بعد شوية.",
};

export function submitErrorMessage(message: string): string | null {
  const code = Object.keys(SUBMIT_ERRORS).find((key) => message.includes(key));
  return code ? SUBMIT_ERRORS[code] : null;
}

// ============ طلبات الدكاترة (بتتعالج في /orders) ============

export type RequestStatus = "pending_review" | "accepted" | "rejected" | "expired";

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  pending_review: "جديد",
  accepted: "اتحوّل لطلب",
  rejected: "اترفض",
  expired: "انتهى (30 يوم)",
};

/** أقرب نوع شغل لاسم الخدمة (اقتراح بس وقت القبول) */
export function suggestWorkType(
  services: readonly string[],
  workTypes: readonly { code: string; name: string }[],
): string | null {
  const words = (value: string) =>
    value
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .split(/[\s/،,()-]+/)
      .filter((word) => word.length > 2);
  let best: { code: string; score: number } | null = null;
  for (const type of workTypes) {
    const typeWords = new Set(words(type.name));
    for (const service of services) {
      const score = words(service).filter((word) => typeWords.has(word)).length;
      if (score > 0 && (!best || score > best.score)) best = { code: type.code, score };
    }
  }
  return best?.code ?? null;
}

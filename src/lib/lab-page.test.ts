import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_FORM,
  RESERVED_SLUGS,
  TEETH_REQUIRED_MESSAGE,
  coerceRequestInput,
  formToJson,
  parseForm,
  defaultServices,
  defaultWorkingHours,
  normalizeSlugInput,
  openState,
  parseFields,
  parsePublicLabPage,
  parseServices,
  parseWorkingHours,
  settingsFromRow,
  settingsToPublicPage,
  slugError,
  submitErrorMessage,
  suggestSlug,
  suggestWorkType,
  validateLabPageSettings,
  validateRequest,
  type PublicLabPage,
  type RequestInput,
} from "./lab-page";
import { PLAN_KEYS, hasFeature } from "./plans";
import { requestFileError, requestFilesError, requestMimeFor } from "./request-files";

const root = process.cwd();
const migration = readFileSync(join(root, "supabase/migrations/044_lab_page.sql"), "utf8");

function functionBody(name: string): string {
  const start = migration.indexOf(`create or replace function public.${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  const end = migration.indexOf("\n$$;", start);
  return migration.slice(start, end);
}

describe("رابط الصفحة (slug)", () => {
  it("بيقبل الحروف الصغيرة والأرقام والشرطة", () => {
    expect(slugError("alnoor-lab")).toBeNull();
    expect(slugError("lab2026")).toBeNull();
  });

  it("بيرفض الطول والشكل الغلط والمحجوز", () => {
    expect(slugError("ab")).not.toBeNull();
    expect(slugError("a".repeat(41))).not.toBeNull();
    expect(slugError("Al-Noor")).not.toBeNull();
    expect(slugError("al--noor")).not.toBeNull();
    expect(slugError("-noor")).not.toBeNull();
    expect(slugError("noor-")).not.toBeNull();
    expect(slugError("معمل")).not.toBeNull();
    for (const reserved of ["admin", "api", "requests", "settings", "preview", "l"]) {
      expect(slugError(reserved), reserved).toMatch(/محجوز|حرف/);
    }
  });

  it("normalizeSlugInput بيصغّر وبيحوّل المسافات لشرطة", () => {
    expect(normalizeSlugInput("  Al Noor Lab ")).toBe("al-noor-lab");
  });

  it("suggestSlug من الاسم الإنجليزي أو lab-xxxx", () => {
    expect(suggestSlug("Smile Lab", "abc")).toBe("smile-lab");
    expect(suggestSlug("معمل النور", "9f3a1c2d-0000")).toBe("lab-9f3a1c");
    expect(suggestSlug("API", "77aa")).toBe("lab-77aa");
  });
});

const page: Pick<PublicLabPage, "services" | "fields" | "form"> = {
  services: [
    { id: "s1", name: "تاج زيركون", note: null, priceFrom: null },
    { id: "s2", name: "كوبري", note: null, priceFrom: 900 },
  ],
  fields: [
    { id: "f1", label: "الخامة", type: "choice", options: ["زيركون", "إيماكس"], required: true },
    { id: "f2", label: "اسم المساعد", type: "text", options: [], required: false },
  ],
  form: DEFAULT_FORM,
};

const good: RequestInput = {
  doctorName: "  أحمد   محمد ",
  doctorPhone: "0100 123 4567",
  clinic: "عيادة الابتسامة",
  patientName: "منى",
  patientAge: "٣٥",
  services: ["s2", "s1", "s1", "ghost"],
  teeth: ["21", "11"],
  shade: "A2",
  dueDate: "2026-12-05",
  notes: " ",
  answers: { f1: "إيماكس", f9: "x" },
};

describe("طلب الدكتور (validateRequest)", () => {
  it("بيرجّع payload نضيف بنفس مفاتيح الـ RPC", () => {
    const result = validateRequest(good, page, "2026-11-30");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload).toEqual({
      doctor_name: "أحمد محمد",
      doctor_phone: "01001234567",
      clinic_name: "عيادة الابتسامة",
      patient_name: "منى",
      patient_age: 35,
      services: ["s2", "s1"],
      teeth: ["11", "21"],
      shade: "A2",
      due_date: "2026-12-05",
      notes: null,
      answers: [{ id: "f1", value: "إيماكس" }],
    });
  });

  it("الأخطاء لكل خانة", () => {
    const result = validateRequest(
      {
        ...good,
        doctorName: "أ",
        doctorPhone: "0123",
        patientAge: "200",
        services: ["ghost"],
        teeth: ["99"],
        shade: "Z9",
        dueDate: "2026-11-01",
        answers: { f1: "ذهب" },
      },
      page,
      "2026-11-30",
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fieldErrors).sort()).toEqual(
      ["doctor_name", "doctor_phone", "due_date", "field_f1", "patient_age", "services", "shade", "teeth"].sort(),
    );
  });

  it("السؤال الإجباري لازم يتجاوب", () => {
    const result = validateRequest({ ...good, answers: {} }, page, "2026-11-30");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldErrors.field_f1).toBeTruthy();
  });

  it("اسم المريض بيفضل إجباري حتى لو إعداد الصفحة القديم مخفي بيانات المريض", () => {
    const result = validateRequest(good, { ...page, form: { patient: false, teeth: false, shade: false, dueDate: false, photos: false } }, "2026-11-30");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.patient_name).toBe("منى");
    expect(result.payload.patient_age).toBeNull();
    // الأسنان إجبارية: إعداد قديم مخفيها (teeth: false) بيتتجاهل
    expect(result.payload.teeth).toEqual(["11", "21"]);
    expect(result.payload.shade).toBe("غير محدد");
    expect(result.payload.due_date).toBeNull();
  });

  it("بيرفض الطلب لو اسم المريض فاضي", () => {
    for (const patientName of ["", "   "]) {
      const result = validateRequest({ ...good, patientName }, page, "2026-11-30");
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.fieldErrors.patient_name).toBe("اكتب اسم المريض.");
    }
  });

  it("الأسنان إجبارية: فاضي أو من غير مفتاح بيترفض برسالة واضحة", () => {
    for (const teeth of [[], [""], ["  "]]) {
      const result = validateRequest({ ...good, teeth }, page, "2026-11-30");
      expect(result.ok, JSON.stringify(teeth)).toBe(false);
      if (!result.ok) expect(result.fieldErrors.teeth).toBeTruthy();
    }
    const missing = validateRequest(coerceRequestInput({ ...good, teeth: undefined }), page, "2026-11-30");
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.fieldErrors.teeth).toBe(TEETH_REQUIRED_MESSAGE);
    // حتى لو إعداد الصفحة مخفي الأسنان
    const hidden = validateRequest({ ...good, teeth: [] }, { ...page, form: { ...DEFAULT_FORM, teeth: false } }, "2026-11-30");
    expect(hidden.ok).toBe(false);
  });

  it("أرقام FDI الصحيحة بتتقبل (سنة واحدة أو الفم كله) وبتترتب وبتتشال تكرارها", () => {
    const single = validateRequest({ ...good, teeth: ["46"] }, page, "2026-11-30");
    expect(single.ok).toBe(true);
    if (single.ok) expect(single.payload.teeth).toEqual(["46"]);
    const all = [11, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26, 27, 28, 31, 32, 33, 34, 35, 36, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48].map(String);
    const full = validateRequest({ ...good, teeth: [...all, "11", "48"] }, page, "2026-11-30");
    expect(full.ok).toBe(true);
    if (full.ok) expect(full.payload.teeth).toHaveLength(32);
  });

  it("أرقام غلط بتترفض حتى لو معاها أرقام صح", () => {
    for (const bad of ["99", "19", "50", "09", "1", "111", "abc", "1.1", "11 "]) {
      const result = validateRequest({ ...good, teeth: ["11", bad] }, page, "2026-11-30");
      expect(result.ok, bad).toBe(false);
      if (!result.ok) expect(result.fieldErrors.teeth).toMatch(/مش صحيحة/);
    }
  });

  it("parseForm و validateLabPageSettings: الأسنان دايمًا ظاهرة حتى لو الإعداد القديم مخفيها", () => {
    expect(parseForm({ teeth: false, shade: false }).teeth).toBe(true);
    expect(parseForm({ teeth: false, shade: false }).shade).toBe(false);
    expect(parseForm(null).teeth).toBe(true);
    expect(formToJson({ ...DEFAULT_FORM, teeth: false }).teeth).toBe(true);
    const lab = { id: "9f3a1c2d-1111-2222-3333-444455556666", name: "معمل", phone: null, address: null };
    expect(settingsFromRow({ form_options: { teeth: false } }, lab).form.teeth).toBe(true);
    const parsed = parsePublicLabPage({ slug: "noor", name: "معمل", services: [], form: { teeth: false } });
    expect(parsed?.form.teeth).toBe(true);
    const saved = validateLabPageSettings({ ...settingsFromRow(null, lab), form: { ...DEFAULT_FORM, teeth: false } });
    expect(saved.ok).toBe(true);
    if (saved.ok) expect((saved.row.form_options as { teeth: boolean }).teeth).toBe(true);
  });

  it("coerceRequestInput بيتعامل مع أي حاجة جاية من المتصفح", () => {
    const coerced = coerceRequestInput({ doctorName: 5, services: ["s1", 3, null], answers: ["x"], teeth: "11" });
    expect(coerced.doctorName).toBe("");
    expect(coerced.services).toEqual(["s1"]);
    expect(coerced.answers).toEqual({});
    expect(coerced.teeth).toEqual([]);
    expect(() => validateRequest(coerceRequestInput(null), page, "2026-11-30")).not.toThrow();
  });

  it("رسايل أخطاء الـ RPC", () => {
    expect(submitErrorMessage('P0001: rate_limited')).toMatch(/طلبات كتير/);
    expect(submitErrorMessage("something else")).toBeNull();
  });
});

describe("خدمات وأسئلة المالك", () => {
  it("parseServices بيشيل الفاضي والمكرر، والسعر بيظهر بس لو فيه رقم", () => {
    const services = parseServices([
      { id: "s1", name: " تاج ", price_from: "1500", show_price: true },
      { id: "s1", name: "مكرر" },
      { id: "bad id!", name: "x" },
      { id: "s2", name: "" },
      { id: "s3", name: "كوبري", price_from: "abc", show_price: true },
    ]);
    expect(services).toEqual([
      { id: "s1", name: "تاج", note: "", priceFrom: 1500, showPrice: true },
      { id: "s3", name: "كوبري", note: "", priceFrom: null, showPrice: false },
    ]);
  });

  it("parseFields: سؤال اختيار محتاج اختيارين على الأقل", () => {
    const fields = parseFields([
      { id: "f1", label: "الخامة", type: "choice", options: ["زيركون"] },
      { id: "f2", label: "الخامة", type: "choice", options: ["زيركون", "زيركون", "إيماكس"], required: true },
      { id: "f3", label: "ملاحظة", type: "weird" },
    ]);
    expect(fields).toEqual([
      { id: "f2", label: "الخامة", type: "choice", options: ["زيركون", "إيماكس"], required: true },
      { id: "f3", label: "ملاحظة", type: "text", options: [], required: false },
    ]);
  });

  it("الخدمات الافتراضية لمعمل جديد", () => {
    const services = defaultServices();
    expect(services.length).toBeGreaterThanOrEqual(8);
    expect(new Set(services.map((service) => service.id)).size).toBe(services.length);
    expect(services.every((service) => !service.showPrice && service.priceFrom === null)).toBe(true);
  });

  it("suggestWorkType بيلاقي أقرب نوع شغل", () => {
    const types = [
      { code: "zr", name: "زيركون مونوليثك" },
      { code: "pfm", name: "بورسلين على معدن" },
    ];
    expect(suggestWorkType(["تاج زيركون"], types)).toBe("zr");
    expect(suggestWorkType(["تاج بورسلين على معدن"], types)).toBe("pfm");
    expect(suggestWorkType(["طقم كامل"], types)).toBeNull();
  });
});

describe("المواعيد", () => {
  it("parseWorkingHours بيرفض الشكل الغلط", () => {
    expect(parseWorkingHours(defaultWorkingHours())).toHaveLength(7);
    expect(parseWorkingHours([])).toBeNull();
    const bad = defaultWorkingHours();
    bad[0] = { closed: false, open: "18:00", close: "09:00" };
    expect(parseWorkingHours(bad)).toBeNull();
  });

  it("openState بتوقيت القاهرة", () => {
    const hours = defaultWorkingHours();
    // الاثنين 30 نوفمبر 2026، 2 الضهر في القاهرة
    const monday = openState(hours, new Date("2026-11-30T12:00:00Z"));
    expect(monday.day).toBe(2);
    expect(monday.open).toBe(true);
    expect(monday.label).toContain("فاتح");
    // الجمعة إجازة → بيفتح بكرة (السبت)
    const friday = openState(hours, new Date("2026-12-04T12:00:00Z"));
    expect(friday.day).toBe(6);
    expect(friday.open).toBe(false);
    expect(friday.label).toContain("بكرة");
    // الاثنين 7 الصبح قبل الفتح
    expect(openState(hours, new Date("2026-11-30T05:00:00Z")).label).toContain("بيفتح النهارده");
  });
});

describe("إعدادات المالك", () => {
  const lab = { id: "9f3a1c2d-1111-2222-3333-444455556666", name: "معمل النور", phone: "01001234567", address: "الدقي" };

  it("صفحة جديدة: خدمات افتراضية ورقم الواتساب من بيانات المعمل", () => {
    const settings = settingsFromRow(null, lab);
    expect(settings.isPublished).toBe(false);
    expect(settings.acceptRequests).toBe(true);
    expect(settings.slug).toBe("lab-9f3a1c");
    expect(settings.whatsapp).toBe("01001234567");
    expect(settings.services.length).toBeGreaterThan(0);
  });

  it("validateLabPageSettings بيرجّع صف بنفس أعمدة الجدول", () => {
    const settings = { ...settingsFromRow(null, lab), slug: "Al Noor", phone: "02 2123 4567", isPublished: true };
    const result = validateLabPageSettings(settings);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.row.slug).toBe("al-noor");
    expect(result.row.phone).toBe("0221234567");
    expect(result.row.whatsapp_phone).toBe("01001234567");
    expect(result.row.working_hours).toBeNull();
    expect(Object.keys(result.row).sort()).toEqual(
      [
        "accept_requests",
        "address",
        "custom_fields",
        "description",
        "form_options",
        "intro_message",
        "is_published",
        "phone",
        "services",
        "slug",
        "tagline",
        "thank_you_message",
        "theme",
        "whatsapp_phone",
        "working_hours",
      ].sort(),
    );
  });

  it("الأخطاء: رابط محجوز، واتساب غلط، مواعيد غلط، استقبال من غير خدمات", () => {
    const hours = defaultWorkingHours();
    hours[1] = { closed: false, open: "20:00", close: "10:00" };
    const result = validateLabPageSettings({
      ...settingsFromRow(null, lab),
      slug: "admin",
      whatsapp: "0223456789",
      showHours: true,
      hours,
      services: [],
      acceptRequests: true,
      tagline: "x".repeat(91),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(["hours", "services", "slug", "tagline", "whatsapp"]);
  });

  it("المعاينة: السعر بيظهر بس للخدمة اللي متفعّل لها", () => {
    const settings = settingsFromRow(null, lab);
    settings.services[0] = { ...settings.services[0], priceFrom: 1200, showPrice: true };
    settings.services[1] = { ...settings.services[1], priceFrom: 800, showPrice: false };
    const preview = settingsToPublicPage(settings, { name: lab.name, city: "الجيزة", governorate: null }, null);
    expect(preview.services[0].priceFrom).toBe(1200);
    expect(preview.services[1].priceFrom).toBeNull();
    expect(preview.canRequest).toBe(true);
  });

  it("parsePublicLabPage: مفيش طلبات من غير خدمات، واللوجو بيتحوّل لرابط عام", () => {
    const parsed = parsePublicLabPage(
      { slug: "noor", name: "معمل النور", theme: "nope", services: [], can_request: true, logo_path: `${lab.id}/logo-a.jpg` },
      "https://x.supabase.co/",
    );
    expect(parsed?.canRequest).toBe(false);
    expect(parsed?.theme).toBe("teal");
    expect(parsed?.logoUrl).toBe(`https://x.supabase.co/storage/v1/object/public/lab-page-assets/${lab.id}/logo-a.jpg`);
    expect(parsePublicLabPage(null)).toBeNull();
  });
});

describe("ملفات الطلب", () => {
  it("الأنواع والأحجام المسموحة", () => {
    expect(requestFileError({ name: "scan.STL", size: 1000 })).toBeNull();
    expect(requestFileError({ name: "photo.jpg", size: 1000 })).toBeNull();
    expect(requestFileError({ name: "virus.exe", size: 1000 })).not.toBeNull();
    expect(requestFileError({ name: "big.pdf", size: 21 * 1024 * 1024 })).not.toBeNull();
    expect(requestFileError({ name: "empty.png", size: 0 })).not.toBeNull();
    expect(requestFilesError(Array.from({ length: 7 }, (_, i) => ({ name: `${i}.jpg`, size: 10 })))).not.toBeNull();
    expect(requestMimeFor("stl")).toBe("application/octet-stream");
    expect(requestMimeFor("jpg")).toBe("image/jpeg");
  });
});

describe("migration 044 (فحص ثابت)", () => {
  it("الكلمات المحجوزة نفسها في الكود والداتابيز", () => {
    const body = functionBody("is_reserved_slug");
    const listed = [...body.matchAll(/'([a-z-]+)'/g)].map((match) => match[1]);
    expect([...listed].sort()).toEqual([...RESERVED_SLUGS].sort());
  });

  it("باقات الصفحة في الداتابيز = plans.ts", () => {
    const body = functionBody("plan_allows_lab_page");
    const listed = /p_plan in \(([^)]*)\)/.exec(body)?.[1].match(/'(\w+)'/g)?.map((value) => value.replaceAll("'", ""));
    expect(listed).toEqual(PLAN_KEYS.filter((plan) => hasFeature(plan, "lab_public_page")));
  });

  it("الإرسال للسيرفر بس (service_role)", () => {
    expect(migration).toMatch(
      /revoke all on function public\.submit_lab_page_request\(text, text, text, jsonb\) from public, anon, authenticated;/,
    );
    expect(migration).toMatch(/grant execute on function public\.submit_lab_page_request\(text, text, text, jsonb\) to service_role;/);
  });

  it("الصفحة العامة للزوار، والمحتوى الداخلي مقفول", () => {
    expect(migration).toMatch(/grant execute on function public\.get_public_lab_page\(text\) to anon/);
    expect(migration).toMatch(/revoke all on function public\.lab_page_payload\(uuid, boolean\) from public, anon, authenticated;/);
    expect(migration).not.toMatch(/grant execute on function public\.lab_page_payload/);
  });

  it("محتوى الصفحة ما فيهوش بيانات داخلية", () => {
    const body = functionBody("lab_page_payload");
    expect(body).not.toMatch(/'lab_id'|token|doctor|'plan'|owner/);
    expect(body).toMatch(/show_price/);
  });

  it("القبول SECURITY INVOKER عشان حد الباقة يتحسب", () => {
    const body = functionBody("accept_order_request");
    expect(body).not.toMatch(/security definer/i);
    expect(body).toMatch(/public\.is_owner\(\)/);
  });

  it("كل دالة SECURITY DEFINER ليها search_path", () => {
    const definers = migration.match(/security definer/g)?.length ?? 0;
    const withPath = migration.match(/security definer\s+set search_path = public/g)?.length ?? 0;
    expect(definers).toBeGreaterThan(0);
    expect(withPath).toBe(definers);
  });

  it("anon مالوش صلاحية على الجداول", () => {
    for (const table of ["lab_public_pages", "order_requests", "order_request_files", "public_submit_log"]) {
      expect(migration, table).toMatch(new RegExp(`revoke all on public\\.${table} from anon`));
      expect(migration, table).toMatch(new RegExp(`alter table public\\.${table} enable row level security`));
    }
  });
});

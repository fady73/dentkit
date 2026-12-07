import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CLAIM_METHODS,
  REJECT_REASON_PRESETS,
  defaultPaidOn,
  filtersToQuery,
  parseTransferFilters,
  periodRange,
  validateMethodLabel,
  validatePaidOn,
  validateRejectReason,
  validateTransferredOn,
} from "./payment-claims";
import { paymentMethodName } from "./catalog";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const TODAY = "2026-11-30";

describe("اسم الطريقة", () => {
  it("other لازم له اسم من 2 لـ 40 حرف", () => {
    expect(validateMethodLabel("other", "")).toMatchObject({ ok: false });
    expect(validateMethodLabel("other", " ا ")).toMatchObject({ ok: false });
    expect(validateMethodLabel("other", "ا".repeat(41))).toMatchObject({ ok: false });
    expect(validateMethodLabel("other", "  إيداع   في الفرع ")).toEqual({ ok: true, value: "إيداع في الفرع" });
  });

  it("باقي الطرق من غير اسم", () => {
    for (const method of CLAIM_METHODS.filter((item) => item !== "other")) {
      expect(validateMethodLabel(method, "أي حاجة")).toEqual({ ok: true, value: null });
    }
  });

  it("العرض: other بيعرض الاسم اللي كتبه الدكتور", () => {
    expect(paymentMethodName("other", "إيداع في الفرع")).toBe("إيداع في الفرع");
    expect(paymentMethodName("other", null)).toBe("أخرى");
    expect(paymentMethodName("bank_transfer", null)).toBe("تحويل بنكي");
    expect(paymentMethodName("instapay")).toBe("إنستاباي");
  });
});

describe("تاريخ التحويل", () => {
  it("اختياري", () => {
    expect(validateTransferredOn("", TODAY)).toEqual({ ok: true, value: null });
  });

  it("النهارده وآخر 60 يوم مقبولين", () => {
    expect(validateTransferredOn(TODAY, TODAY)).toEqual({ ok: true, value: TODAY });
    expect(validateTransferredOn("2026-10-01", TODAY)).toEqual({ ok: true, value: "2026-10-01" });
  });

  it("المستقبل والقديم والغلط مرفوضين", () => {
    expect(validateTransferredOn("2026-12-01", TODAY)).toMatchObject({ ok: false });
    expect(validateTransferredOn("2026-09-01", TODAY)).toMatchObject({ ok: false });
    expect(validateTransferredOn("2026-02-31", TODAY)).toMatchObject({ ok: false });
    expect(validateTransferredOn("امبارح", TODAY)).toMatchObject({ ok: false });
  });
});

describe("تاريخ الدفعة عند التأكيد", () => {
  it("الافتراضي تاريخ التحويل لو صحيح، وإلا النهارده", () => {
    expect(defaultPaidOn("2026-11-28", TODAY)).toBe("2026-11-28");
    expect(defaultPaidOn(null, TODAY)).toBe(TODAY);
    expect(defaultPaidOn("2026-12-05", TODAY)).toBe(TODAY);
  });

  it("اللي المالك يكتبه: مش في المستقبل وخلال سنة", () => {
    expect(validatePaidOn("2026-11-01", TODAY)).toEqual({ ok: true, value: "2026-11-01" });
    expect(validatePaidOn("2026-12-01", TODAY)).toMatchObject({ ok: false });
    expect(validatePaidOn("2025-01-01", TODAY)).toMatchObject({ ok: false });
    expect(validatePaidOn("", TODAY)).toMatchObject({ ok: false });
  });
});

describe("سبب الرفض إجباري", () => {
  it("بيرفض الفاضي والقصير", () => {
    expect(validateRejectReason("")).toMatchObject({ ok: false });
    expect(validateRejectReason("  ا ")).toMatchObject({ ok: false });
    expect(validateRejectReason("   ")).toMatchObject({ ok: false });
  });

  it("بيقبل السبب وبيقصّه عند 200 حرف", () => {
    expect(validateRejectReason(" الصورة مش واضحة ")).toEqual({ ok: true, value: "الصورة مش واضحة" });
    const long = validateRejectReason("ب".repeat(300));
    expect(long.ok && long.value.length).toBe(200);
    for (const preset of REJECT_REASON_PRESETS) expect(validateRejectReason(preset).ok).toBe(true);
  });
});

describe("فلاتر صفحة التحويلات", () => {
  const doctor = "0b6f0c3e-8b57-4a39-9a1e-5d1f7a6f4c11";

  it("الافتراضي من غير فلاتر وكل الفترات", () => {
    expect(parseTransferFilters({}, TODAY)).toEqual({
      status: null,
      doctor: null,
      method: null,
      period: "all",
      from: null,
      to: null,
      page: 1,
    });
  });

  it("بيقبل القيم الصحيحة ويتجاهل الغلط", () => {
    const filters = parseTransferFilters(
      { status: "pending", doctor, method: "bank_transfer", period: "7d", page: "3" },
      TODAY,
    );
    expect(filters).toMatchObject({ status: "pending", doctor, method: "bank_transfer", period: "7d", page: 3 });
    expect(filters.from).toBe("2026-11-24");
    expect(filters.to).toBe(TODAY);

    const bad = parseTransferFilters(
      { status: "x", doctor: "1; drop table", method: "paypal", period: "nope", page: "-4" },
      TODAY,
    );
    expect(bad).toMatchObject({ status: null, doctor: null, method: null, period: "all", page: 1 });
  });

  it("الفترات", () => {
    expect(periodRange("today", TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(periodRange("month", TODAY)).toEqual({ from: "2026-11-01", to: TODAY });
    expect(periodRange("all", TODAY)).toEqual({ from: null, to: null });
    expect(periodRange("custom", TODAY, "2026-11-10", "2026-11-20")).toEqual({ from: "2026-11-10", to: "2026-11-20" });
    // التواريخ المقلوبة بتتعدّل، والغلط بيتشال
    expect(periodRange("custom", TODAY, "2026-11-20", "2026-11-10")).toEqual({ from: "2026-11-10", to: "2026-11-20" });
    expect(periodRange("custom", TODAY, "nope", "2026-11-20")).toEqual({ from: null, to: "2026-11-20" });
  });

  it("query string للترقيم من غير الصفحة", () => {
    const filters = parseTransferFilters({ status: "pending", period: "custom", from: "2026-11-01", page: "2" }, TODAY);
    expect(filtersToQuery(filters)).toBe("status=pending&period=custom&from=2026-11-01");
    expect(filtersToQuery(parseTransferFilters({}, TODAY))).toBe("");
  });
});

describe("migration 038 (قيود الداتابيز)", () => {
  const sql = read("supabase/migrations/038_payment_transfers.sql");

  it("بتضيف الطرق الأربعة في الجداول التلاتة", () => {
    for (const table of ["lab_payment_methods", "payment_claims", "payments"]) {
      expect(sql, table).toContain(`'public.${table}'::regclass`);
    }
    expect(sql).toMatch(/payment_claims_method_check[\s\S]*?'instapay', 'vodafone_cash', 'bank_transfer', 'other'/);
    expect(sql).toMatch(/lab_payment_methods_kind_check[\s\S]*?'bank_transfer', 'other'/);
    expect(sql).toMatch(/payments_method_check[\s\S]*?'bank_transfer', 'other'/);
  });

  it("other لازم له اسم من 2 لـ 40، وتاريخ التحويل محدود", () => {
    expect(sql).toMatch(/method = 'other' and char_length\(btrim\(coalesce\(method_label, ''\)\)\) between 2 and 40/);
    expect(sql).toContain("transferred_on < v_today - 60");
  });

  it("سبب الرفض إجباري في الداتابيز", () => {
    expect(sql).toMatch(/char_length\(v_reason\) < 3/);
  });

  it("التأكيد بيقفل الصف ويمنع دفعة تانية لنفس الإيصال", () => {
    expect(sql).toMatch(/for update/);
    expect(sql).toMatch(/c\.status <> 'pending'/);
    expect(sql).toMatch(/create unique index if not exists payment_claims_payment_uidx/);
  });

  it("الدوال للمالك بس ومن غير anon، والقايمة security invoker (الـ RLS شغّالة)", () => {
    expect(sql).toMatch(/revoke all on function public\.confirm_payment_claim\(uuid, numeric, date\) from public, anon/);
    expect(sql).toMatch(/revoke all on function public\.reject_payment_claim\(uuid, text\) from public, anon/);
    expect(sql).toMatch(/revoke all on function public\.payment_claims_page\([^)]*\) from public, anon/);
    expect(sql).toMatch(/revoke all on function public\.payment_claims_summary\([^)]*\) from public, anon/);
    expect(sql.match(/^security invoker$/gm)).toHaveLength(2);
    expect(sql.match(/if not public\.is_owner\(\)/g)).toHaveLength(2);
  });

  it("رد البوابة العامة من غير مسار الصورة، والـ Realtime متفعّل", () => {
    const info = /function public\.get_doctor_pay_info[\s\S]*?\$\$;/.exec(sql)?.[0] ?? "";
    expect(info).not.toContain("proof_path");
    expect(info).toContain("'method_label'");
    expect(info).toContain("'transferred_on'");
    expect(sql).toContain("alter publication supabase_realtime add table public.payment_claims");
  });

  it("مفيش policy جديدة للـ anon على payment_claims", () => {
    expect(sql).not.toMatch(/create policy[^;]*payment_claims[^;]*to anon/i);
  });

  it("ملف الفحص موجود", () => {
    expect(read("supabase/checks/038_payment_transfers.sql")).toContain("كل الفحوصات عدّت");
  });
});

describe("صفحة التحويلات: للمالك بس ومفتوحة لكل الباقات", () => {
  const page = read("src/app/(app)/payments/transfers/page.tsx");
  const sidebar = read("src/components/sidebar-nav.tsx");

  it("الصفحة بتستخدم requireOwner ومفيهاش قفل باقة", () => {
    expect(page).toContain("requireOwner()");
    expect(page).not.toMatch(/FeatureLock|hasFeature|featureBlockedMessage/);
  });

  it("السايدبار: للمالك بس وبالـ badge", () => {
    expect(sidebar).toMatch(/href: "\/payments\/transfers"[^}]*ownerOnly: true, strictOwner: true/);
    expect(sidebar).toContain("تحويلات في انتظار التأكيد");
  });

  it("التأكيد والرفض للمالك بس", () => {
    const actions = read("src/app/(app)/accounts/actions.ts");
    expect(actions).toMatch(/confirmPaymentClaim[\s\S]*?ctx\.role !== "owner"/);
    expect(actions).toMatch(/rejectPaymentClaim[\s\S]*?ctx\.role !== "owner"/);
  });

  it("تحصيل الدفع مقفول على السيرفر في الإعدادات ولينك الدكتور", () => {
    expect(read("src/app/(app)/settings/actions.ts")).toMatch(/featureBlockedMessage\(ctx\.lab\.id, "payment_collection"\)/);
    expect(read("src/lib/doctor-link.ts")).toMatch(/hasFeature\(access, "payment_collection"\)/);
    expect(read("src/app/d/[token]/actions.ts")).toMatch(/hasFeature\(doctor\.access, "payment_collection"\)/);
    expect(read("src/app/(app)/settings/page.tsx")).toMatch(/feature="payment_collection"/);
  });
});

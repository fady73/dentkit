import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACTIVE_FEATURES,
  COMING_SOON_FEATURES,
  PLANS,
  PLAN_KEYS,
  billingCycle,
  effectivePlan,
  extendOneMonth,
  featuresOf,
  getLimit,
  hasFeature,
  minPlanFor,
  nextPlanWithMoreOf,
  normalizePlanKey,
  ordersLimitState,
  planName,
  type FeatureKey,
  type PlanKey,
} from "./plans";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("الباقة الفعلية", () => {
  it("باقة التجربة ما بتنتهيش", () => {
    expect(effectivePlan("trial", null, "2026-11-25")).toMatchObject({ plan: "trial", expired: false });
  });

  it("باقة مدفوعة شغالة بتحسب الأيام المتبقية", () => {
    expect(effectivePlan("basic", "2026-12-05", "2026-11-25")).toMatchObject({
      plan: "basic",
      expired: false,
      daysLeft: 10,
    });
  });

  it("باقة مدفوعة منتهية بترجع للتجربة", () => {
    expect(effectivePlan("pro", "2026-11-01", "2026-11-25")).toMatchObject({ plan: "trial", expired: true });
  });

  it("باقة مدفوعة من غير تاريخ انتهاء بتفضل شغالة", () => {
    expect(effectivePlan("enterprise", null, "2026-11-25")).toMatchObject({
      plan: "enterprise",
      expired: false,
      daysLeft: null,
    });
  });
});

describe("حدود الباقات (getLimit)", () => {
  it.each<[PlanKey, number | null, number | null]>([
    ["trial", 10, 1],
    ["basic", 40, 2],
    ["pro", null, 5],
    ["enterprise", null, null],
  ])("%s: طلبات %s ومستخدمين %s", (plan, orders, users) => {
    expect(getLimit(plan, "orders_per_month")).toBe(orders);
    expect(getLimit(plan, "users")).toBe(users);
    expect(getLimit({ plan }, "users")).toBe(users);
  });

  it("الحد بيتطابق مع migration 034", () => {
    const sql = read("supabase/migrations/034_plans_restructure.sql");
    expect(sql).toMatch(/'trial'[^;]*?10/s);
    expect(sql).toMatch(/'basic'[^;]*?40/s);
    for (const [plan, users] of [
      ["trial", 1],
      ["basic", 2],
      ["pro", 5],
    ] as const) {
      expect(getLimit(plan, "users")).toBe(users);
    }
    expect(sql).toMatch(/plan_users_limit/);
  });

  it("أقل باقة حدّها أعلى", () => {
    expect(nextPlanWithMoreOf("trial", "orders_per_month")).toBe("basic");
    expect(nextPlanWithMoreOf("basic", "orders_per_month")).toBe("pro");
    expect(nextPlanWithMoreOf("pro", "orders_per_month")).toBeNull();
    expect(nextPlanWithMoreOf("pro", "users")).toBe("enterprise");
    expect(nextPlanWithMoreOf("enterprise", "users")).toBeNull();
  });
});

describe("الميزات (hasFeature)", () => {
  const matrix: Record<PlanKey, { yes: FeatureKey[]; no: FeatureKey[] }> = {
    // تحصيل الدفع (الإيصالات والتحويلات وتذكير الدفع) مفتوح لكل الباقات بما فيها التجربة
    trial: {
      yes: ["payment_collection", "payment_reminders"],
      no: ["doctor_intake", "lab_public_page", "doctor_order_details", "doctor_push", "lab_notifications", "expenses", "profit_per_item"],
    },
    basic: {
      yes: [
        "doctor_intake",
        "lab_public_page",
        "doctor_order_details",
        "payment_collection",
        "payment_reminders",
        "doctor_push",
        "lab_notifications",
        "realtime_orders",
        "daily_summary",
        "overdue_reminders",
      ],
      no: ["technician_roles", "expenses", "recurring_expenses", "net_profit", "profit_per_item"],
    },
    pro: {
      yes: ["doctor_intake", "lab_public_page", "payment_collection", "technician_roles", "expenses", "recurring_expenses", "net_profit"],
      no: ["profit_per_item", "profit_per_doctor"],
    },
    enterprise: {
      yes: ["expenses", "profit_per_item", "profit_per_doctor", ...COMING_SOON_FEATURES],
      no: [],
    },
  };

  for (const plan of PLAN_KEYS) {
    it(`${plan}: الميزات المتاحة والمقفولة`, () => {
      for (const feature of matrix[plan].yes) expect(hasFeature(plan, feature), `${plan} → ${feature}`).toBe(true);
      for (const feature of matrix[plan].no) expect(hasFeature(plan, feature), `${plan} ✗ ${feature}`).toBe(false);
    });
  }

  it("كل باقة فيها اللي قبلها", () => {
    for (let i = 1; i < PLAN_KEYS.length; i += 1) {
      const before = featuresOf(PLAN_KEYS[i - 1]);
      const now = featuresOf(PLAN_KEYS[i]);
      for (const feature of before) expect(now.has(feature)).toBe(true);
    }
  });

  it("كل ميزة ليها باقة واحدة بتضيفها", () => {
    const all = [...ACTIVE_FEATURES, ...COMING_SOON_FEATURES];
    for (const feature of all) {
      expect(PLANS.filter((plan) => plan.features.includes(feature))).toHaveLength(1);
    }
  });

  it("minPlanFor", () => {
    expect(minPlanFor("doctor_intake")).toBe("basic");
    expect(minPlanFor("lab_public_page")).toBe("basic");
    expect(minPlanFor("payment_collection")).toBe("trial");
    expect(minPlanFor("payment_reminders")).toBe("trial");
    expect(minPlanFor("expenses")).toBe("pro");
    expect(minPlanFor("profit_per_item")).toBe("enterprise");
  });

  it("إشعارات الدكتور في الـ edge function بتطابق الإعداد", () => {
    const source = read("supabase/functions/order-push/index.ts");
    const listed = /PUSH_PLANS = \[([^\]]*)\]/.exec(source)?.[1].match(/"(\w+)"/g)?.map((s) => s.replaceAll('"', ""));
    const expected = PLAN_KEYS.filter((plan) => hasFeature(plan, "doctor_push"));
    expect(listed).toEqual(expected);
  });
});

describe("أسماء ومفاتيح قديمة", () => {
  it("الأسماء المعروضة", () => {
    expect(PLAN_KEYS.map(planName)).toEqual(["تجربة", "أساسي", "احترافي", "مؤسسات"]);
  });

  it("المفاتيح القديمة بتتحوّل (starter→trial, small→basic, lab→pro)", () => {
    expect(normalizePlanKey("starter")).toBe("trial");
    expect(normalizePlanKey("small")).toBe("basic");
    expect(normalizePlanKey("lab")).toBe("pro");
    expect(normalizePlanKey("pro")).toBe("pro");
    expect(normalizePlanKey("nope")).toBeNull();
  });
});

describe("تنبيه 80% من حد الطلبات", () => {
  it("32 من 40 تنبيه، 31 عادي، 40 وصل الحد", () => {
    expect(ordersLimitState(31, 40)).toBe("ok");
    expect(ordersLimitState(32, 40)).toBe("warn");
    expect(ordersLimitState(39, 40)).toBe("warn");
    expect(ordersLimitState(40, 40)).toBe("full");
    expect(ordersLimitState(8, 10)).toBe("warn");
    expect(ordersLimitState(10, 10)).toBe("full");
    expect(ordersLimitState(500, null)).toBe("unlimited");
  });
});

describe("من غير أسعار", () => {
  it("إعداد الباقات وصفحاتها ما فيهاش أسعار", () => {
    for (const file of [
      "src/lib/plans.ts",
      "src/app/page.tsx",
      "src/app/(app)/subscription/page.tsx",
      "src/components/plan-banner.tsx",
      "src/components/feature-lock.tsx",
      "src/lib/plan-upgrade.ts",
    ]) {
      const source = read(file);
      expect(source, file).not.toMatch(/ج\.م|annualPrice|COMPETITORS|plan\.price|\bprice:/);
    }
  });
});

describe("تمديد الاشتراك شهر", () => {
  it("من النهارده لو الاشتراك منتهي أو مفيش", () => {
    expect(extendOneMonth(null, "2026-11-25")).toBe("2026-12-25");
    expect(extendOneMonth("2026-10-01", "2026-11-25")).toBe("2026-12-25");
  });

  it("من تاريخ الانتهاء لو لسه شغال", () => {
    expect(extendOneMonth("2026-12-10", "2026-11-25")).toBe("2027-01-10");
  });

  it("بيتعامل مع آخر الشهر", () => {
    expect(extendOneMonth("2027-01-31", "2027-01-15")).toBe("2027-02-28");
  });

  it("الفترة 30 يوم من تاريخ التسجيل وبتتكرر", () => {
    expect(billingCycle("2026-11-01", "2026-11-01")).toEqual({ start: "2026-11-01", end: "2026-12-01", daysLeft: 30 });
    expect(billingCycle("2026-11-01", "2026-11-20")).toEqual({ start: "2026-11-01", end: "2026-12-01", daysLeft: 11 });
    expect(billingCycle("2026-11-01", "2026-12-01")).toEqual({ start: "2026-12-01", end: "2026-12-31", daysLeft: 30 });
  });
});

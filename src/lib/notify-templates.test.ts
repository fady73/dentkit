import { describe, expect, it } from "vitest";
import {
  ALL_KINDS,
  MAX_BODY,
  MAX_TITLE,
  OWNER_ONLY_KINDS,
  STAFF_KINDS,
  buildNotification,
  clip,
  isStaffKind,
  safeInternalUrl,
  scrubSensitive,
  type NotifyKind,
  type NotifyParams,
} from "./notify-templates";

// بيانات فيها أسعار وأرقام تليفون في كل مكان ممكن: الفني مايشوفش أي حاجة منهم
const NASTY: NotifyParams = {
  doctorName: "أحمد 01012345678 500 جنيه",
  name: "د. سارة 01098765432",
  patientName: "محمود (EGP 1,200)",
  caseType: "تاج زيركون 800 ج.م",
  services: "تبييض بـ 300 جنيه، تلميع 01111111111",
  techName: "علي 01222222222",
  statusLabel: "جاهز للتسليم 250 جنيه",
  actorName: "المالك +20 100 123 4567",
  amount: 4500,
  months: 3,
  orderId: "11111111-2222-3333-4444-555555555555",
  doctorId: "99999999-2222-3333-4444-555555555555",
  planName: "أساسي",
  daysLeft: 3,
  percent: 90,
  used: 45,
  limit: 50,
  resource: "الطلبات",
  today: 2,
  tomorrow: 3,
  late: 1,
  hours: 30,
};

const PHONE = /(?:\+|00)?\d(?:[\s\-.]?\d){6,}/;
const MONEY = /(?:جنيه|ج\.م|EGP|L\.?E)/i;

describe("kinds", () => {
  it("كل الأنواع للمالك بس أو للطاقم", () => {
    expect([...ALL_KINDS].sort()).toEqual([...OWNER_ONLY_KINDS, ...STAFF_KINDS].sort());
    for (const kind of STAFF_KINDS) expect(isStaffKind(kind)).toBe(true);
    for (const kind of OWNER_ONLY_KINDS) expect(isStaffKind(kind)).toBe(false);
  });
});

describe("buildNotification", () => {
  it("الفني مابياخدش أنواع المالك", () => {
    for (const kind of OWNER_ONLY_KINDS) expect(buildNotification(kind, NASTY, "technician"), kind).toBeNull();
  });

  it("نسخة الفني من غير أسعار ولا أرقام تليفون أبدًا", () => {
    for (const kind of STAFF_KINDS) {
      const n = buildNotification(kind, NASTY, "technician");
      expect(n, kind).not.toBeNull();
      const text = `${n!.title} ${n!.body}`;
      expect(text, `${kind}: ${text}`).not.toMatch(PHONE);
      expect(text, `${kind}: ${text}`).not.toMatch(MONEY);
      expect(text, `${kind}: ${text}`).not.toMatch(/(?:500|1,200|800|300|4500|4,500|250)/);
    }
  });

  it("طلب الصفحة العامة من غير تليفون أو سعر حتى للمالك، ورابطه الأوردر نفسه", () => {
    const n = buildNotification("doctor_order", NASTY, "owner")!;
    expect(`${n.title} ${n.body}`).not.toMatch(PHONE);
    expect(`${n.title} ${n.body}`).not.toMatch(MONEY);
    expect(n.title).toContain("طلب جديد من د.");
    expect(n.url).toBe("/orders/11111111-2222-3333-4444-555555555555");
    expect(buildNotification("doctor_order", { name: "سارة" }, "owner")!.url).toBe("/orders");
  });

  it("طلب الصفحة اللي ما نزلش أوردر (حد الباقة مثلًا): محتاج مراجعة ورابطه فلتر صفحة المعمل", () => {
    const n = buildNotification("doctor_order", { ...NASTY, pending: "1" }, "owner")!;
    expect(n.title).toBe("طلب من صفحة المعمل محتاج مراجعة");
    expect(n.url).toBe("/orders?status=requests");
    expect(`${n.title} ${n.body}`).not.toMatch(PHONE);
  });

  it("طلب الصفحة اللي نزل أوردر: رقم الطلب بس (A-123)، من غير الرقم المرجعي", () => {
    const params = { name: "سارة", patientName: "منى", services: "زيركون", orderId: "o1", orderNumber: 1042, ref: "123456", requestId: "r1" };
    const owner = buildNotification("doctor_order", params, "owner")!;
    const tech = buildNotification("doctor_order", params, "technician")!;
    for (const n of [owner, tech]) {
      expect(n.body).toContain("رقم الطلب A-1042");
      expect(`${n.title} ${n.body}`).not.toContain("123456");
      expect(n.body).not.toContain("#");
    }
    expect(buildNotification("doctor_order", { name: "سارة" }, "owner")!.body).not.toContain("رقم الطلب");
    expect(buildNotification("doctor_order", { ...params, pending: "1" }, "owner")!.body).not.toContain("رقم الطلب");
  });

  it("المالك ممكن يشوف المبالغ في تحويل الدفع والمستحقات", () => {
    const transfer = buildNotification("payment_transfer", NASTY, "owner")!;
    expect(transfer.body).toMatch(/4[,٬.]?500/);
    const dues = buildNotification("dues_overdue", NASTY, "owner")!;
    expect(dues.body).toMatch(/4[,٬.]?500/);
    expect(dues.url).toBe("/doctors/99999999-2222-3333-4444-555555555555");
  });

  it("العنوان 60 والنص 160 بحد أقصى، ومفيش فاضي", () => {
    const long: NotifyParams = Object.fromEntries(Object.keys(NASTY).map((key) => [key, "ا".repeat(500)]));
    long.amount = 1e12;
    for (const kind of ALL_KINDS) {
      const n = buildNotification(kind as NotifyKind, long, "owner");
      expect(n, kind).not.toBeNull();
      expect(Array.from(n!.title).length, `${kind} title`).toBeLessThanOrEqual(MAX_TITLE);
      expect(Array.from(n!.body).length, `${kind} body`).toBeLessThanOrEqual(MAX_BODY);
      expect(n!.title.length, kind).toBeGreaterThan(0);
      expect(n!.action.length, kind).toBeGreaterThan(0);
    }
  });

  it("الروابط داخلية بس لكل نوع، حتى مع معرّفات ملغومة", () => {
    const evil: NotifyParams = { orderId: "//evil.example/x", doctorId: "https://evil.example", requestId: "\\evil" };
    for (const kind of ALL_KINDS) {
      const n = buildNotification(kind as NotifyKind, evil, "owner")!;
      expect(n.url, kind).toMatch(/^\/[^/\\]/);
      expect(n.url, kind).not.toMatch(/^\/\//);
      expect(n.url, kind).not.toContain("://");
      expect(n.url, kind).not.toMatch(/\s/);
    }
  });

  it("بيشتغل بدون أي بيانات", () => {
    for (const kind of ALL_KINDS) {
      const n = buildNotification(kind as NotifyKind, {}, "owner");
      expect(n, kind).not.toBeNull();
      expect(n!.title.length).toBeGreaterThan(0);
      expect(n!.body.length, kind).toBeGreaterThan(0);
    }
  });

  it("الـ tag ثابت لنفس الطلب وبيستبدل الإشعار القديم", () => {
    const a = buildNotification("new_order", { orderId: "o1" }, "owner")!;
    const b = buildNotification("new_order", { orderId: "o1" }, "technician")!;
    const c = buildNotification("new_order", { orderId: "o2" }, "owner")!;
    expect(a.tag).toBe(b.tag);
    expect(a.tag).not.toBe(c.tag);
    expect(a.tag).not.toMatch(/\s/);
  });

  it("الاشتراك الأرقام صح", () => {
    expect(buildNotification("subscription_expiring", { daysLeft: 1, planName: "برو" }, "owner")!.body).toContain("بكرة");
    expect(buildNotification("subscription_expiring", { daysLeft: 0 }, "owner")!.body).toContain("النهارده");
    expect(buildNotification("plan_limit", { percent: 100, resource: "الطلبات" }, "owner")!.title).toContain("وصلت");
  });
});

describe("clip", () => {
  it("بيضغط المسافات وبيشيل رموز التحكم وتغيير الاتجاه", () => {
    expect(clip("  أهلاً \n\t بيك\u202e  ", 50)).toBe("أهلاً بيك");
  });
  it("بيقص بنقطة حذف من غير ما يكسر الحروف", () => {
    const out = clip("😀".repeat(10), 5);
    expect(Array.from(out).length).toBe(5);
    expect(out.endsWith("…")).toBe(true);
  });
  it("بيتعامل مع null", () => {
    expect(clip(null, 10)).toBe("");
  });
});

describe("scrubSensitive", () => {
  it("بيمسح التليفونات (عربي وإنجليزي) والأسعار", () => {
    expect(scrubSensitive("د. علي 01012345678")).toBe("د. علي");
    expect(scrubSensitive("د. علي ٠١٠١٢٣٤٥٦٧٨")).toBe("د. علي");
    expect(scrubSensitive("تاج 500 جنيه · مريض")).toBe("تاج · مريض");
    expect(scrubSensitive("EGP 1,200 تاج")).toBe("تاج");
    expect(scrubSensitive("تاج رقم 12")).toBe("تاج رقم 12");
  });
});

describe("safeInternalUrl", () => {
  it("بيقبل المسارات الداخلية بس", () => {
    expect(safeInternalUrl("/orders/1?x=1")).toBe("/orders/1?x=1");
    expect(safeInternalUrl("/")).toBe("/");
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil", "orders/1", "javascript:alert(1)", "/a b", "/a\nb", ""]) {
      expect(safeInternalUrl(bad, "/today"), bad).toBe("/today");
    }
    expect(safeInternalUrl(null)).toBe("/today");
    expect(safeInternalUrl(`/${"a".repeat(400)}`)).toBe("/today");
  });

  it("رابط /requests القديم (من إشعارات مخزّنة) بيتحوّل لطلبات الدكاترة جوه /orders", () => {
    expect(safeInternalUrl("/requests")).toBe("/orders?status=requests");
    expect(safeInternalUrl("/requests?status=accepted")).toBe("/orders?status=requests");
    expect(safeInternalUrl("/requests-other")).toBe("/requests-other");
  });
});

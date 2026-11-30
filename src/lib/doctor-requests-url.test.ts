import { describe, expect, it } from "vitest";
import { DOCTOR_REQUESTS_HREF, legacyRequestsTarget, ordersBadgeCount, resolveLegacyInternalUrl } from "./doctor-requests-url";

describe("فلتر طلبات صفحة المعمل (جوه /orders)", () => {
  it("الرابط الأساسي هو فلتر من صفحة المعمل", () => {
    expect(DOCTOR_REQUESTS_HREF).toBe("/orders?status=requests");
  });
});

describe("عداد خانة الطلبات", () => {
  it("بيجمع المستلمة والطلبات اللي محتاجة مراجعة", () => {
    expect(ordersBadgeCount(3, 2)).toBe(5);
    expect(ordersBadgeCount(0, 4)).toBe(4);
    expect(ordersBadgeCount(2, 0)).toBe(2);
    expect(ordersBadgeCount(0, 0)).toBe(0);
    expect(ordersBadgeCount(Number.NaN, -1)).toBe(0);
  });
});

describe("تحويل /requests القديمة", () => {
  it("/requests بأي تاب قديم بتروح لفلتر صفحة المعمل (مفيش تابات قبول/رفض تاني)", () => {
    expect(legacyRequestsTarget()).toBe("/orders?status=requests");
  });

  it("إشعارات قديمة رابطها /requests بتتحوّل وقت القراءة", () => {
    expect(resolveLegacyInternalUrl("/requests")).toBe("/orders?status=requests");
    expect(resolveLegacyInternalUrl("/requests/")).toBe("/orders?status=requests");
    expect(resolveLegacyInternalUrl("/requests?status=rejected")).toBe("/orders?status=requests");
    expect(resolveLegacyInternalUrl("/requests?status=accepted#x")).toBe("/orders?status=requests");
    expect(resolveLegacyInternalUrl("/orders/abc")).toBe("/orders/abc");
    expect(resolveLegacyInternalUrl("/requests-x")).toBe("/requests-x");
  });
});

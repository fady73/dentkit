import { describe, expect, it } from "vitest";
import { buildServiceWorker } from "./fcm-sw";
import { FALLBACK_FIREBASE_CONFIG } from "./firebase-config";

describe("buildServiceWorker", () => {
  const js = buildServiceWorker(FALLBACK_FIREBASE_CONFIG);

  it("بيعرض الإشعار بنفسه في onBackgroundMessage", () => {
    expect(js).toContain("messaging.onBackgroundMessage");
    expect(js).toContain("self.registration.showNotification");
  });

  it("الأيقونة من الرسالة، والافتراضي مسار موجود فعلًا (/icon من غير امتداد بيرجع 404)", () => {
    expect(js).toContain('data.icon || "/icon.png"');
    expect(js).toContain('data.badge || "/badge"');
    expect(js).not.toMatch(/"\/icon"/);
  });

  it("الضغط بيفتح الرابط اللي في الرسالة، ومن جوه الموقع بس", () => {
    expect(js).toContain("notificationclick");
    expect(js).toContain("event.notification.data.url");
    expect(js).toContain("target.origin !== self.location.origin");
  });

  it("ما بيكررش رسالة فيها notification (Firebase بيعرضها لوحده)", () => {
    expect(js).toContain("if (payload.notification) return;");
  });

  it("السكريبت نفسه JavaScript سليم", () => {
    expect(() => new Function(js.replace(/importScripts\([^)]*\);/g, ""))).not.toThrow();
  });
});

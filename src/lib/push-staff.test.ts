import { describe, expect, it } from "vitest";
import { FALLBACK_FIREBASE_CONFIG, resolveFirebaseConfig } from "@/lib/firebase-config";
import { buildServiceWorker } from "@/lib/fcm-sw";
import { BANNER_SNOOZE_MS, bannerSnoozed, storedPlatform } from "@/lib/push-env";
import { validToken } from "@/lib/push-tokens";

describe("resolveFirebaseConfig", () => {
  it("بيرجع الاحتياطي لو المتغيرات ناقصة", () => {
    expect(resolveFirebaseConfig({})).toEqual(FALLBACK_FIREBASE_CONFIG);
    expect(resolveFirebaseConfig({ apiKey: "k", projectId: "p" })).toEqual(FALLBACK_FIREBASE_CONFIG);
  });

  it("بياخد المتغيرات لو كاملة", () => {
    const config = resolveFirebaseConfig({
      apiKey: " key ",
      authDomain: "p.firebaseapp.com",
      projectId: "p",
      messagingSenderId: "123",
      appId: "1:123:web:abc",
    });
    expect(config.apiKey).toBe("key");
    expect(config.storageBucket).toBe("p.appspot.com");
    expect(config.projectId).toBe("p");
  });
});

describe("buildServiceWorker", () => {
  const js = buildServiceWorker(FALLBACK_FIREBASE_CONFIG);

  it("بيحقن إعدادات Firebase ويعرض الإشعار", () => {
    expect(js).toContain(JSON.stringify(FALLBACK_FIREBASE_CONFIG));
    expect(js).toContain("onBackgroundMessage");
    expect(js).toContain("notificationclick");
  });

  it("بيمنع فتح روابط برا الموقع", () => {
    expect(js).toContain("target.origin !== self.location.origin");
  });
});

describe("push-env", () => {
  it("بيحول المنصة للقيم المسموحة في الداتابيز", () => {
    expect(storedPlatform("desktop")).toBe("web");
    expect(storedPlatform("ios")).toBe("ios");
    expect(storedPlatform("android")).toBe("android");
  });

  it("إخفاء البانر 3 أيام", () => {
    const now = 1_000_000_000_000;
    expect(bannerSnoozed(null, now)).toBe(false);
    expect(bannerSnoozed("abc", now)).toBe(false);
    expect(bannerSnoozed(String(now - 1000), now)).toBe(true);
    expect(bannerSnoozed(String(now - BANNER_SNOOZE_MS - 1), now)).toBe(false);
    expect(bannerSnoozed(String(now + 5000), now)).toBe(false);
  });
});

describe("validToken", () => {
  it("بيرفض الفاضي والقصير وفيه مسافات", () => {
    expect(validToken("")).toBe(false);
    expect(validToken("short")).toBe(false);
    expect(validToken("a".repeat(30) + " b")).toBe(false);
    expect(validToken(null)).toBe(false);
  });
  it("بيقبل توكن عادي", () => {
    expect(validToken("a".repeat(150))).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import manifest from "@/app/manifest";
import { MANIFEST_ICONS, PWA_ICON_SIZES } from "./app-icons";
import { buildServiceWorker, OFFLINE_URL } from "./fcm-sw";
import { FALLBACK_FIREBASE_CONFIG } from "./firebase-config";
import { INSTALL_STEPS, installMode, isIosSafari } from "./pwa-install";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";

describe("installMode", () => {
  it("مفتوح من الأيقونة = متثبّت، حتى لو فيه prompt", () => {
    expect(installMode({ standalone: true, hasPrompt: true, userAgent: ANDROID_CHROME })).toBe("installed");
  });

  it("Chrome بعت الحدث = نافذة التثبيت على طول", () => {
    expect(installMode({ standalone: false, hasPrompt: true, userAgent: ANDROID_CHROME })).toBe("prompt");
  });

  it("الآيفون: Safari خطوات المشاركة، وأي متصفح تاني لازم يروح Safari", () => {
    expect(isIosSafari(IPHONE_SAFARI)).toBe(true);
    expect(isIosSafari(IPHONE_CHROME)).toBe(false);
    expect(installMode({ standalone: false, hasPrompt: false, userAgent: IPHONE_SAFARI })).toBe("ios-safari");
    expect(installMode({ standalone: false, hasPrompt: false, userAgent: IPHONE_CHROME })).toBe("ios-other");
  });

  it("من غير حدث ومش آيفون = خطوات يدوية", () => {
    expect(installMode({ standalone: false, hasPrompt: false, userAgent: ANDROID_CHROME })).toBe("manual");
    for (const steps of Object.values(INSTALL_STEPS)) expect(steps.length).toBeGreaterThan(0);
  });
});

describe("المانيفست", () => {
  const m = manifest();

  it("فيه اللي Chrome محتاجه عشان يعرض التثبيت", () => {
    expect(m.id).toBe("/");
    expect(m.start_url).toBe("/today");
    expect(m.scope).toBe("/");
    expect(m.display).toBe("standalone");
    const sizes = (m.icons ?? []).map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
  });

  it("الأيقونات المتولّدة كلها بمقاسات موجودة في الـ route", () => {
    for (const icon of MANIFEST_ICONS) {
      const match = /^\/app-icon\/(\d+)$/.exec(icon.src);
      if (match) expect(PWA_ICON_SIZES as readonly number[]).toContain(Number(match[1]));
    }
  });
});

describe("service worker: التطبيق", () => {
  const js = buildServiceWorker(FALLBACK_FIREBASE_CONFIG);

  it("بيخزن صفحة مفيش نت ويعرضها لما فتح الصفحة يفشل", () => {
    expect(js).toContain(`const OFFLINE_URL = "${OFFLINE_URL}"`);
    expect(js).toContain('addEventListener("fetch"');
    expect(js).toContain('request.mode !== "navigate"');
    expect(js).toContain("caches.match(OFFLINE_URL)");
  });

  it("Firebase جوه try عشان فشله ما يوقفش التطبيق", () => {
    const tryAt = js.indexOf("try {");
    expect(tryAt).toBeGreaterThan(-1);
    expect(js.indexOf("importScripts(")).toBeGreaterThan(tryAt);
    expect(js).toContain("if (messaging) messaging.onBackgroundMessage");
  });

  it("صفحة مفيش نت عامة (من غير تسجيل دخول) وثابتة", () => {
    const proxy = readFileSync(join(process.cwd(), "src/proxy.ts"), "utf8");
    expect(proxy).toContain(`"${OFFLINE_URL}"`);
    const page = readFileSync(join(process.cwd(), "src/app/offline/page.tsx"), "utf8");
    expect(page).toContain('dynamic = "force-static"');
  });
});

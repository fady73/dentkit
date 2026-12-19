import type { FirebaseWebConfig } from "@/lib/firebase-config";
import { APP_ICON, BADGE_ICON } from "@/lib/app-icons";

// Service worker لإشعارات Firebase. بيتولّد من السيرفر عشان ياخد نفس إعدادات المتصفح (NEXT_PUBLIC_FIREBASE_*)
// من غير ما نكرر القيم في ملف ثابت. بيستقبل الرسايل (data فقط) ويعرض الإشعار بالعربي.
// لو الموقع مفتوح في تاب ظاهر، Firebase بيبعت الرسالة للصفحة (onMessage) مش لـ onBackgroundMessage،
// والصفحة بتعرضها بنفسها (showForegroundNotification في lib/fcm-client).
/** اسم الكاش: غيّر الرقم لو صفحة "مفيش نت" اتغيرت عشان الأجهزة تاخد الجديدة */
export const OFFLINE_CACHE = "dentkit-offline-v1";
export const OFFLINE_URL = "/offline";

export function buildServiceWorker(config: FirebaseWebConfig): string {
  return `// ===== التطبيق (PWA) =====
// صفحة "مفيش نت" بتتخزن وقت التثبيت، وأي فتح لصفحة من غير نت بيعرضها بدل صفحة خطأ المتصفح.
// مفيش تخزين لأي صفحة فيها بيانات المعمل: الصفحات دايمًا من الشبكة.
const OFFLINE_CACHE = "${OFFLINE_CACHE}";
const OFFLINE_URL = "${OFFLINE_URL}";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, "${APP_ICON}"]))
      .catch(() => undefined),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("dentkit-offline-") && key !== OFFLINE_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  event.respondWith(
    fetch(request).catch(() =>
      caches.match(OFFLINE_URL).then((cached) => cached || new Response("مفيش اتصال بالإنترنت", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } })),
    ),
  );
});

// ===== الإشعارات (Firebase) =====
// لو مكتبة Firebase ما اتحمّلتش، التطبيق نفسه (التثبيت وصفحة مفيش نت) يفضل شغال.
let messaging = null;
try {
  importScripts("https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js");
  importScripts("https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js");
  firebase.initializeApp(${JSON.stringify(config)});
  messaging = firebase.messaging();
} catch (error) {
  messaging = null;
}

if (messaging) messaging.onBackgroundMessage((payload) => {
  // رسالة فيها notification بيعرضها Firebase لوحده، فمنكررهاش. رسايلنا data فقط.
  if (payload.notification) return;
  const data = payload.data || {};
  return self.registration.showNotification(data.title || "المعمل", {
    body: data.body || "",
    icon: data.icon || ${JSON.stringify(APP_ICON)},
    badge: data.badge || ${JSON.stringify(BADGE_ICON)},
    lang: "ar",
    dir: "rtl",
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    vibrate: [120, 60, 120],
    timestamp: Date.now(),
    actions: [{ action: "open", title: data.action || "افتح" }],
    data: { url: data.url || "/" },
  });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || "/";
  // الرابط لازم يكون جوّه الموقع بس
  let target;
  try {
    target = new URL(raw, self.location.origin);
    if (target.origin !== self.location.origin) target = new URL("/", self.location.origin);
  } catch (error) {
    target = new URL("/", self.location.origin);
  }

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        const open = new URL(client.url);
        if (open.origin !== self.location.origin || !("focus" in client)) continue;
        if (open.pathname + open.search === target.pathname + target.search) return client.focus();
      }
      for (const client of list) {
        if (new URL(client.url).origin === self.location.origin && "navigate" in client && "focus" in client) {
          return client.focus().then(() => client.navigate(target.href));
        }
      }
      return self.clients.openWindow(target.href);
    }),
  );
});
`;
}

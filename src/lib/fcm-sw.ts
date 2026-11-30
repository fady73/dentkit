import type { FirebaseWebConfig } from "@/lib/firebase-config";
import { APP_ICON, BADGE_ICON } from "@/lib/app-icons";

// Service worker لإشعارات Firebase. بيتولّد من السيرفر عشان ياخد نفس إعدادات المتصفح (NEXT_PUBLIC_FIREBASE_*)
// من غير ما نكرر القيم في ملف ثابت. بيستقبل الرسايل (data فقط) ويعرض الإشعار بالعربي.
// لو الموقع مفتوح في تاب ظاهر، Firebase بيبعت الرسالة للصفحة (onMessage) مش لـ onBackgroundMessage،
// والصفحة بتعرضها بنفسها (showForegroundNotification في lib/fcm-client).
export function buildServiceWorker(config: FirebaseWebConfig): string {
  return `importScripts("https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js");

firebase.initializeApp(${JSON.stringify(config)});

const messaging = firebase.messaging();

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

messaging.onBackgroundMessage((payload) => {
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

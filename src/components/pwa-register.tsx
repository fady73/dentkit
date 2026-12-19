"use client";

import { useEffect } from "react";
import { FCM_SW_PATH } from "@/lib/firebase-config";
import { markInstalled, setDeferredPrompt, type InstallPromptEvent } from "@/lib/pwa-install";

// بيتحط مرة واحدة في الـ layout الرئيسي:
// 1) بيسجّل الـ service worker (نفس بتاع الإشعارات) عشان المتصفح يعتبر الموقع تطبيق قابل للتثبيت
//    ويعرض صفحة "مفيش نت" بدل صفحة الخطأ.
// 2) بيمسك حدث beforeinstallprompt بدري (بيتبعت مرة واحدة) عشان زرار "نزّل التطبيق" يستخدمه بعدين.
export function PwaRegister() {
  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault(); // نخفي شريط المتصفح التلقائي، وزرارنا هو اللي يعرض النافذة
      setDeferredPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => markInstalled();
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    if ("serviceWorker" in navigator && window.isSecureContext) {
      const register = () => navigator.serviceWorker.register(FCM_SW_PATH).catch(() => undefined);
      if (document.readyState === "complete") void register();
      else window.addEventListener("load", register, { once: true });
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  return null;
}

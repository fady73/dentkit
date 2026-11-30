// Firebase Cloud Messaging في المتصفح: تسجيل الـ service worker وأخذ التوكن. للمتصفح بس.
import { FCM_SW_PATH, FIREBASE_CONFIG } from "@/lib/firebase-config";
import { APP_ICON, BADGE_ICON } from "@/lib/app-icons";

export class TimeoutError extends Error {
  constructor(label: string) {
    super(`${label}: timeout`);
    this.name = "TimeoutError";
  }
}

/** أي خطوة في الإشعارات ليها حد أقصى، عشان الصفحة ما تفضلش "جاري التحقق" للأبد */
export function withTimeout<T>(promise: Promise<T>, ms: number, label = "push"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(label)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export async function fcmSupported(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) return false;
  const { isSupported } = await import("firebase/messaging");
  return isSupported();
}

/** الـ service worker بتاع الإشعارات لو اتسجل قبل كده (من غير ما نسجله) */
export async function existingRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!("serviceWorker" in navigator)) return undefined;
  return navigator.serviceWorker.getRegistration(FCM_SW_PATH);
}

/**
 * فحص محلي سريع من غير شبكة: فيه اشتراك push على الجهاز ده ولا لأ.
 * بيرجع null لو مفيش service worker متسجل أصلًا.
 */
export async function hasLocalSubscription(): Promise<boolean | null> {
  const registration = await existingRegistration();
  if (!registration) return null;
  const subscription = await registration.pushManager.getSubscription();
  return subscription !== null;
}

// بيستنى الـ worker بتاع التسجيل ده بالذات يبقى active (navigator.serviceWorker.ready ممكن يستنى للأبد
// لو الصفحة مش تحت scope الـ worker أو لو فيه worker تاني).
function activated(registration: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  if (registration.active) return Promise.resolve(registration);
  const worker = registration.installing ?? registration.waiting;
  if (!worker) return Promise.resolve(registration);
  return new Promise((resolve) => {
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated") resolve(registration);
    });
  });
}

// بيرجع توكن الجهاز. لو الإذن اتسمح قبل كده، الدالة بترجع التوكن من غير ما تطلب الإذن تاني.
export async function getFcmToken(): Promise<string> {
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
  if (!vapidKey) throw new Error("NEXT_PUBLIC_FIREBASE_VAPID_KEY مش متظبط");

  const { initializeApp, getApps, getApp } = await import("firebase/app");
  const { getMessaging, getToken } = await import("firebase/messaging");

  const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  const registration = await activated(await navigator.serviceWorker.register(FCM_SW_PATH));
  const token = await getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: registration });
  if (!token) throw new Error("مفيش توكن");
  return token;
}

// بيشيل توكن الجهاز ده من Firebase (لما الموظف يقفل الإشعارات). أي خطأ بيتسكت.
export async function deleteFcmToken(): Promise<void> {
  try {
    const { getApps, getApp } = await import("firebase/app");
    const { getMessaging, deleteToken } = await import("firebase/messaging");
    if (!getApps().length) return;
    await deleteToken(getMessaging(getApp()));
  } catch {
    // ignore
  }
}

/**
 * عرض إشعار وصل والموقع مفتوح. Firebase بيبعت الرسالة للصفحة بدل الـ service worker لما يكون فيه تاب ظاهر،
 * فلو الصفحة ما عرضتهوش بنفسها مش هيظهر popup (الجرس بس اللي هيتحدث).
 */
export async function showForegroundNotification(data: Record<string, string>, fallbackTitle: string): Promise<void> {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const title = data.title || fallbackTitle;
  const options: NotificationOptions & { renotify?: boolean } = {
    body: data.body || "",
    icon: data.icon || APP_ICON,
    badge: data.badge || BADGE_ICON,
    lang: "ar",
    dir: "rtl",
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    data: { url: data.url || "/" },
  };
  const registration = await existingRegistration().catch(() => undefined);
  if (registration) {
    await registration.showNotification(title, options);
    return;
  }
  // مفيش service worker (نادر): إشعار عادي من الصفحة، والضغط عليه بيفتح الرابط
  const notification = new Notification(title, options);
  notification.onclick = () => {
    window.focus();
    window.location.assign(data.url || "/");
  };
}

// الرسايل اللي بتيجي والصفحة مفتوحة (الـ service worker مش بيعرضها في الحالة دي)
export async function watchForegroundMessages(onMessageData: (data: Record<string, string>) => void): Promise<() => void> {
  const { getApps, getApp, initializeApp } = await import("firebase/app");
  const { getMessaging, onMessage } = await import("firebase/messaging");
  const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  return onMessage(getMessaging(app), (payload) => onMessageData(payload.data ?? {}));
}

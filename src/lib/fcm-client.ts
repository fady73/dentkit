// Firebase Cloud Messaging في المتصفح: تسجيل الـ service worker وأخذ التوكن. للمتصفح بس.
import { FCM_SW_PATH, FIREBASE_CONFIG } from "@/lib/firebase-config";

export async function fcmSupported(): Promise<boolean> {
  const { isSupported } = await import("firebase/messaging");
  return isSupported();
}

// بيرجع توكن الجهاز. لو الإذن اتسمح قبل كده، الدالة بترجع التوكن من غير ما تطلب الإذن تاني.
export async function getFcmToken(): Promise<string> {
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
  if (!vapidKey) throw new Error("NEXT_PUBLIC_FIREBASE_VAPID_KEY مش متظبط");

  const { initializeApp, getApps, getApp } = await import("firebase/app");
  const { getMessaging, getToken } = await import("firebase/messaging");

  const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  const registration = await navigator.serviceWorker.register(FCM_SW_PATH);
  await navigator.serviceWorker.ready;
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

// الرسايل اللي بتيجي والصفحة مفتوحة (الـ service worker مش بيعرضها في الحالة دي)
export async function watchForegroundMessages(onMessageData: (data: Record<string, string>) => void): Promise<() => void> {
  const { getApps, getApp, initializeApp } = await import("firebase/app");
  const { getMessaging, onMessage } = await import("firebase/messaging");
  const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  return onMessage(getMessaging(app), (payload) => onMessageData(payload.data ?? {}));
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { BellOff, BellRing, RotateCw, Share, SquarePlus } from "lucide-react";
import { unregisterPushToken } from "@/app/(app)/push-actions";
import { FCM_SW_PATH } from "@/lib/firebase-config";
import {
  TimeoutError,
  deleteFcmToken,
  fcmSupported,
  getFcmToken,
  hasLocalSubscription,
  watchForegroundMessages,
  withTimeout,
} from "@/lib/fcm-client";
import {
  DENIED_STEPS,
  DENIED_TITLE,
  PUSH_OFF_KEY,
  PUSH_SNOOZE_KEY,
  PUSH_SYNCED_AT_KEY,
  PUSH_TOKEN_KEY,
  bannerSnoozed,
  detectPlatform,
  isStandalone,
  needsServerSync,
  notificationsBlocked,
  storedPlatform,
  type PushPlatform,
} from "@/lib/push-env";
import { APP_ICON, BADGE_ICON } from "@/lib/app-icons";

type Status = "checking" | "unsupported" | "no-key" | "ios-install" | "idle" | "enabled" | "denied" | "error";

/** الفحص المحلي (الإذن + اشتراك الجهاز) */
const CHECK_TIMEOUT_MS = 5_000;
/** جلب التوكن من Firebase وتسجيله على السيرفر */
const SYNC_TIMEOUT_MS = 12_000;

function storage(op: () => void) {
  try {
    op();
  } catch {
    // المتصفح ممكن يمنع localStorage (وضع خاص)
  }
}

function readStorage(key: string): string | null {
  let value: string | null = null;
  storage(() => {
    value = localStorage.getItem(key);
  });
  return value;
}

type SyncResult = { ok: true } | { ok: false; error: string };

// تسجيل التوكن على السيرفر بـ fetch لـ route handler (مش server action) عشان ما يأخرش التنقل بين الصفحات
async function saveToken(token: string): Promise<SyncResult> {
  const response = await fetch("/api/push/staff-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, platform: storedPlatform(detectPlatform()) }),
  });
  const json = (await response.json().catch(() => null)) as SyncResult | null;
  if (!json) return { ok: false, error: "السيرفر ما ردش. جرّب تاني." };
  return json.ok ? { ok: true } : { ok: false, error: json.error };
}

// بتجيب توكن الجهاز وتسجله للموظف الحالي. لو الاتنين (البانر والكارت) شغالين في نفس الوقت بنشارك نفس الطلب.
// force = false: لو التوكن هو هو واتسجل في آخر 24 ساعة ما بنكلمش السيرفر.
let inflight: Promise<SyncResult> | null = null;
function syncToken(force: boolean): Promise<SyncResult> {
  if (!inflight) {
    inflight = (async (): Promise<SyncResult> => {
      try {
        const fcm = await withTimeout(getFcmToken(), SYNC_TIMEOUT_MS, "token");
        if (!force && !needsServerSync(fcm, readStorage(PUSH_TOKEN_KEY), readStorage(PUSH_SYNCED_AT_KEY), Date.now())) {
          return { ok: true };
        }
        const result = await withTimeout(saveToken(fcm), SYNC_TIMEOUT_MS, "save");
        if (!result.ok) return result;
        storage(() => {
          localStorage.setItem(PUSH_TOKEN_KEY, fcm);
          localStorage.setItem(PUSH_SYNCED_AT_KEY, String(Date.now()));
          localStorage.removeItem(PUSH_OFF_KEY);
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof TimeoutError
              ? "خدمة الإشعارات ما ردتش في الوقت. اتأكد من النت وجرّب تاني."
              : "مقدرناش نفعّل الإشعارات على الجهاز ده.",
        };
      }
    })().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

type Detected = { status: Status; error?: string };

// فحص الحالة: المحلي الأول (الإذن واشتراك الجهاز) بحد أقصى 5 ثواني، والسيرفر في الخلفية.
async function detectStatus(vapidKey: string | undefined, platform: PushPlatform): Promise<Detected> {
  if (!vapidKey) return { status: "no-key" };
  if (platform === "ios" && !isStandalone()) return { status: "ios-install" };
  if (!("serviceWorker" in navigator) || !("Notification" in window)) return { status: "unsupported" };

  try {
    const supported = await withTimeout(fcmSupported(), CHECK_TIMEOUT_MS, "supported");
    if (!supported) return { status: "unsupported" };
  } catch {
    return { status: "error", error: "التحقق من دعم المتصفح للإشعارات خد وقت أطول من اللازم." };
  }

  if (Notification.permission === "denied") return { status: "denied" };
  if (Notification.permission !== "granted") return { status: "idle" };
  if (readStorage(PUSH_OFF_KEY) === "1") return { status: "idle" };

  let local: boolean | null;
  try {
    local = await withTimeout(hasLocalSubscription(), CHECK_TIMEOUT_MS, "subscription");
  } catch {
    return { status: "error", error: "التحقق من اشتراك الجهاز خد أكتر من 5 ثواني." };
  }
  if (local) {
    // الجهاز مشترك: الحالة "مفعّلة" على طول، وبنأكد التسجيل على السيرفر في الخلفية (مرة كل 24 ساعة)
    void syncToken(false);
    return { status: "enabled" };
  }
  // الإذن موجود بس الاشتراك اتفقد (مسح بيانات مثلًا): بنعيد الاشتراك
  const result = await syncToken(true);
  return result.ok ? { status: "enabled" } : { status: "error", error: result.error };
}

// presentation="banner": شريط صغير في أعلى التطبيق (بيتخفى 3 أيام لو اتقفل) + عرض الإشعارات والصفحة مفتوحة.
// presentation="card": كارت كامل في صفحة الحساب فيه التفعيل والإيقاف وخطوات حل مشكلة الإذن.
export function StaffPushOptIn({ presentation }: { presentation: "banner" | "card" }) {
  const pathname = usePathname();
  const [status, setStatus] = useState<Status>("checking");
  const [platform, setPlatform] = useState<PushPlatform>("desktop");
  const [snoozed, setSnoozed] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
  // بيزيد مع "حاول تاني" عشان الفحص يتعاد
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const plat = detectPlatform();
    setPlatform(plat);
    setSnoozed(bannerSnoozed(readStorage(PUSH_SNOOZE_KEY), Date.now()));
    detectStatus(vapidKey, plat).then((detected) => {
      if (cancelled) return;
      setStatus(detected.status);
      setMessage(detected.error ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [vapidKey, attempt]);

  function retry() {
    setMessage(null);
    setStatus("checking");
    setAttempt((n) => n + 1);
  }

  // لو الصفحة مفتوحة والإشعار جه، بنعرضه بنفسنا (الـ service worker مش بيعرض في الحالة دي). البانر بس عشان ما يتكررش.
  useEffect(() => {
    if (presentation !== "banner" || status !== "enabled") return;
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    watchForegroundMessages((data) => {
      if (Notification.permission !== "granted") return;
      navigator.serviceWorker.getRegistration(FCM_SW_PATH).then((reg) => {
        reg?.showNotification(data.title || "المعمل", {
          body: data.body || "",
          icon: APP_ICON,
          badge: BADGE_ICON,
          lang: "ar",
          dir: "rtl",
          tag: data.tag || undefined,
          data: { url: data.url || "/" },
        });
      });
    })
      .then((stop) => {
        if (cancelled) stop();
        else unsubscribe = stop;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [presentation, status]);

  function enable() {
    startTransition(async () => {
      setMessage(null);
      // المتصفح قافلها: requestPermission بيرجع denied على طول من غير أي رسالة، فبنعرض الخطوات بدل ما الزرار يلف ويرجع
      if (notificationsBlocked()) {
        setStatus("denied");
        setMessage(`${DENIED_TITLE}. اتبع الخطوات تحت عشان تفتحها.`);
        return;
      }
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setStatus(permission === "denied" ? "denied" : "idle");
          setMessage(
            permission === "denied"
              ? `${DENIED_TITLE}. اتبع الخطوات تحت عشان تفتحها.`
              : "ما اخترتش «سماح». اضغط الزرار تاني واختار «سماح» من رسالة المتصفح.",
          );
          return;
        }
        const result = await syncToken(true);
        if (!result.ok) {
          setMessage(result.error);
          return;
        }
        setStatus("enabled");
        const reg = await navigator.serviceWorker.getRegistration(FCM_SW_PATH);
        reg?.showNotification("المعمل", {
          body: "تمام! الإشعارات اشتغلت على الجهاز ده ✅",
          icon: APP_ICON,
          badge: BADGE_ICON,
          lang: "ar",
          dir: "rtl",
        });
      } catch {
        setMessage("مقدرناش نفعّل الإشعارات على الجهاز ده.");
      }
    });
  }

  function disable() {
    startTransition(async () => {
      setMessage(null);
      let token: string | null = null;
      storage(() => {
        token = localStorage.getItem(PUSH_TOKEN_KEY);
      });
      if (token) await unregisterPushToken(token).catch(() => {});
      await deleteFcmToken();
      storage(() => {
        localStorage.removeItem(PUSH_TOKEN_KEY);
        localStorage.removeItem(PUSH_SYNCED_AT_KEY);
        localStorage.setItem(PUSH_OFF_KEY, "1");
      });
      setStatus("idle");
    });
  }

  function snooze() {
    setSnoozed(true);
    storage(() => localStorage.setItem(PUSH_SNOOZE_KEY, String(Date.now())));
  }

  function recheck() {
    const permission = "Notification" in window ? Notification.permission : "denied";
    if (permission === "granted" || permission === "default") {
      enable();
      return;
    }
    setMessage("لسه متقفلة. اتبع الخطوات اللي فوق، وبعدين اضغط تحقق تاني.");
  }

  if (presentation === "banner") {
    // في صفحة الحساب وصفحة الإشعارات الكارت موجود، فمنكررش
    if (pathname === "/profile" || pathname === "/notifications" || snoozed) return null;
    if (status !== "idle" && status !== "ios-install" && status !== "denied") return null;
    return (
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-h-fffaeb px-3 py-2 text-[13px]">
        {status === "denied" ? (
          <Link href="/profile" className="inline-flex items-center gap-2 font-medium text-h-b42318">
            <BellOff className="size-4" />
            {DENIED_TITLE}. إزاي أفتحها؟
          </Link>
        ) : status === "idle" ? (
          <button type="button" onClick={enable} disabled={pending} className="inline-flex items-center gap-2 font-medium text-warn disabled:opacity-60">
            <BellRing className="size-4" />
            {pending ? "جاري التفعيل..." : "فعّل الإشعارات عشان توصلك تنبيهات الطلبات والمستحقات"}
          </button>
        ) : (
          <Link href="/profile" className="inline-flex items-center gap-2 font-medium text-warn">
            <BellRing className="size-4" />
            فعّل الإشعارات على iPhone (خطوات بسيطة)
          </Link>
        )}
        <button type="button" onClick={snooze} className="shrink-0 text-muted">
          إخفاء
        </button>
        {message && status === "idle" ? <p className="w-full text-h-b42318">{message}</p> : null}
      </div>
    );
  }

  // card
  if (status === "checking") return <p className="text-[13px] text-muted">جاري التحقق من الإشعارات...</p>;

  if (status === "error") {
    return (
      <div className="space-y-3">
        <p className="inline-flex items-center gap-2 text-[14px] font-semibold text-h-b42318">
          <BellOff className="size-4" /> مقدرناش نتأكد من حالة الإشعارات
        </p>
        {message ? <p className="text-[13px] text-h-3e4948">{message}</p> : null}
        <button
          type="button"
          onClick={retry}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-h-d0d5dd px-4 text-sm font-medium text-h-3e4948 transition-colors hover:bg-h-f2f4f7"
        >
          <RotateCw className="size-4" />
          حاول تاني
        </button>
      </div>
    );
  }

  if (status === "enabled") {
    return (
      <div className="space-y-3">
        <p className="inline-flex items-center gap-2 text-[13px] font-medium text-h-067647">
          <BellRing className="size-4" /> الإشعارات مفعّلة على الجهاز ده.
        </p>
        <div>
          <button
            type="button"
            onClick={disable}
            disabled={pending}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-h-d0d5dd px-4 text-sm font-medium text-h-3e4948 transition-colors hover:bg-h-f2f4f7 disabled:opacity-60"
          >
            <BellOff className="size-4" />
            {pending ? "جاري الإيقاف..." : "إيقاف الإشعارات على الجهاز ده"}
          </button>
        </div>
      </div>
    );
  }

  if (status === "denied") {
    return (
      <div className="space-y-3">
        <p className="inline-flex items-center gap-2 text-[14px] font-semibold text-h-b42318">
          <BellOff className="size-4" /> {DENIED_TITLE}
        </p>
        <ol className="list-decimal space-y-1 pr-5 text-[13px] leading-6 text-h-3e4948">
          {DENIED_STEPS[platform].map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <button
          type="button"
          onClick={recheck}
          disabled={pending}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-h-0f6e6b px-4 text-sm font-medium text-white transition-colors hover:bg-[#0b2e2d] disabled:opacity-60"
        >
          <BellRing className="size-4" />
          {pending ? "جاري التحقق..." : "عدّلت الإعدادات، تحقق"}
        </button>
        {message ? <p className="text-[13px] text-h-b42318">{message}</p> : null}
      </div>
    );
  }

  if (status === "ios-install") {
    return (
      <ol className="space-y-2 rounded-2xl bg-h-f6f7f9 p-4 text-[14px] text-h-3e4948">
        <li className="flex items-center gap-2">
          <Share className="size-4 shrink-0 text-h-0f6e6b" /> اضغط زرار المشاركة في Safari تحت.
        </li>
        <li className="flex items-center gap-2">
          <SquarePlus className="size-4 shrink-0 text-h-0f6e6b" /> اختار «Add to Home Screen».
        </li>
        <li className="flex items-center gap-2">
          <BellRing className="size-4 shrink-0 text-h-0f6e6b" /> افتح التطبيق من الأيقونة الجديدة، وارجع هنا وفعّل الإشعارات.
        </li>
      </ol>
    );
  }

  if (status === "no-key") {
    return <p className="text-[13px] text-h-667085">الإشعارات لسه مش متظبطة على السيرفر (مفتاح VAPID ناقص).</p>;
  }

  if (status === "unsupported") {
    return <p className="text-[13px] text-h-667085">الإشعارات مش متاحة على المتصفح ده.</p>;
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={enable}
        disabled={pending}
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-h-0f6e6b px-4 text-sm font-medium text-white transition-colors hover:bg-[#0b2e2d] disabled:opacity-60"
      >
        <BellRing className="size-4" />
        {pending ? "جاري التفعيل..." : "فعّل الإشعارات على الجهاز ده"}
      </button>
      {message ? <p className="text-[13px] text-h-b42318">{message}</p> : null}
    </div>
  );
}

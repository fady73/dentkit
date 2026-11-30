"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { BellOff, BellRing, Share, SquarePlus } from "lucide-react";
import { registerPushToken, unregisterPushToken } from "@/app/(app)/push-actions";
import { FCM_SW_PATH } from "@/lib/firebase-config";
import { deleteFcmToken, fcmSupported, getFcmToken, watchForegroundMessages } from "@/lib/fcm-client";
import {
  DENIED_STEPS,
  PUSH_OFF_KEY,
  PUSH_SNOOZE_KEY,
  PUSH_TOKEN_KEY,
  bannerSnoozed,
  detectPlatform,
  isStandalone,
  storedPlatform,
  type PushPlatform,
} from "@/lib/push-env";

type Status = "checking" | "unsupported" | "no-key" | "ios-install" | "idle" | "enabled" | "denied";

function storage(op: () => void) {
  try {
    op();
  } catch {
    // المتصفح ممكن يمنع localStorage (وضع خاص)
  }
}

// بتجيب توكن الجهاز وتسجله للموظف الحالي. لو الاتنين (البانر والكارت) شغالين في نفس الوقت بنشارك نفس الطلب.
let inflight: Promise<{ ok: true } | { ok: false; error: string }> | null = null;
function syncToken() {
  if (!inflight) {
    inflight = (async () => {
      try {
        const fcm = await getFcmToken();
        const result = await registerPushToken(fcm, storedPlatform(detectPlatform()));
        if (!result.ok) return { ok: false as const, error: result.error };
        storage(() => {
          localStorage.setItem(PUSH_TOKEN_KEY, fcm);
          localStorage.removeItem(PUSH_OFF_KEY);
        });
        return { ok: true as const };
      } catch {
        return { ok: false as const, error: "مقدرناش نفعّل الإشعارات على الجهاز ده." };
      }
    })().finally(() => {
      inflight = null;
    });
  }
  return inflight;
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

  useEffect(() => {
    let cancelled = false;
    async function check() {
      const plat = detectPlatform();
      setPlatform(plat);
      let isSnoozed = false;
      storage(() => {
        isSnoozed = bannerSnoozed(localStorage.getItem(PUSH_SNOOZE_KEY), Date.now());
      });
      setSnoozed(isSnoozed);

      let next: Status;
      if (!vapidKey) next = "no-key";
      else if (plat === "ios" && !isStandalone()) next = "ios-install";
      else if (!("serviceWorker" in navigator) || !("Notification" in window) || !(await fcmSupported().catch(() => false))) {
        next = "unsupported";
      } else if (Notification.permission === "denied") next = "denied";
      else if (Notification.permission === "granted") {
        let off = false;
        storage(() => {
          off = localStorage.getItem(PUSH_OFF_KEY) === "1";
        });
        if (off) next = "idle";
        else {
          // الإذن متسمح: بنسجل التوكن تاني (بيصلّح أي اشتراك اتفقد، والسيرفر بيتجاهل المكرر)
          const result = await syncToken();
          next = result.ok ? "enabled" : "idle";
        }
      } else next = "idle";
      if (!cancelled) setStatus(next);
    }
    check();
    return () => {
      cancelled = true;
    };
  }, [vapidKey]);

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
          icon: "/icon",
          badge: "/badge",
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
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setStatus(permission === "denied" ? "denied" : "idle");
          if (permission === "denied") setMessage("الإشعارات لسه متقفلة. اتبع الخطوات تحت.");
          return;
        }
        const result = await syncToken();
        if (!result.ok) {
          setMessage(result.error);
          return;
        }
        setStatus("enabled");
        const reg = await navigator.serviceWorker.getRegistration(FCM_SW_PATH);
        reg?.showNotification("المعمل", {
          body: "تمام! الإشعارات اشتغلت على الجهاز ده ✅",
          icon: "/icon",
          badge: "/badge",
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
    if (status !== "idle" && status !== "ios-install") return null;
    return (
      <div className="no-print mb-4 flex items-center justify-between gap-3 rounded-xl bg-h-fffaeb px-3 py-2 text-[13px]">
        {status === "idle" ? (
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
      </div>
    );
  }

  // card
  if (status === "checking") return <p className="text-[13px] text-muted">جاري التحقق من الإشعارات...</p>;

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
          <BellOff className="size-4" /> الإشعارات متقفلة على الجهاز ده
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

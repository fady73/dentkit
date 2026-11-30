"use client";

import { useEffect, useState, useTransition } from "react";
import { BellOff, BellRing, Share, SquarePlus, X } from "lucide-react";
import { reportPushStatus, subscribeTrackPush } from "@/app/track/[token]/actions";
import { subscribePortalPush } from "@/app/portal/[token]/actions";
import { FCM_SW_PATH } from "@/lib/firebase-config";
import { fcmSupported, getFcmToken, watchForegroundMessages, withTimeout } from "@/lib/fcm-client";
import { DENIED_STEPS, DENIED_TITLE, detectPlatform, isStandalone, notificationsBlocked, type PushPlatform } from "@/lib/push-env";
import { APP_ICON, BADGE_ICON } from "@/lib/app-icons";

type Kind = "order" | "doctor";
type Status = "checking" | "unsupported" | "ios-install" | "idle" | "enabled" | "denied";
type Platform = PushPlatform;

const COPY: Record<Kind, { title: string; text: string; enabled: string }> = {
  order: {
    title: "تابع طلبك أول بأول",
    text: "فعّل الإشعارات ونبلغك على الموبايل أول ما حالة الطلب تتغير، من غير ما تفتح الرابط.",
    enabled: "الإشعارات مفعّلة، هنبلغك أول ما حالة الطلب تتغير.",
  },
  doctor: {
    title: "خليك متابع حسابك وطلباتك",
    text: "فعّل الإشعارات ونبلغك بحالة كل طلباتك، وبتذكير لو فيه مبلغ متأخر.",
    enabled: "الإشعارات مفعّلة على الجهاز ده لكل طلباتك وحسابك.",
  },
};

function statusFor(status: Status): "enabled" | "off" | "denied" | "unsupported" {
  if (status === "enabled") return "enabled";
  if (status === "denied") return "denied";
  if (status === "unsupported") return "unsupported";
  return "off";
}

// المتصفح مش بيسمح يظهر طلب الإذن لوحده من غير ضغطة، فبنعرض شاشة بتشرح وبعدين نطلب الإذن.
export function PushOptIn({
  kind,
  token,
  labName,
  presentation = "sheet",
}: {
  kind: Kind;
  token: string;
  labName: string;
  presentation?: "sheet" | "banner";
}) {
  const [status, setStatus] = useState<Status>("checking");
  const [platform, setPlatform] = useState<Platform>("desktop");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
  const dismissKey = `push-dismissed:${kind}:${token.slice(0, 12)}`;
  const copy = COPY[kind];

  useEffect(() => {
    let cancelled = false;
    async function check() {
      const plat = detectPlatform();
      setPlatform(plat);

      let next: Status;
      if (!vapidKey) next = "unsupported";
      else if (plat === "ios" && !isStandalone()) next = "ios-install";
      else if (!("serviceWorker" in navigator) || !("Notification" in window) || !(await withTimeout(fcmSupported(), 5_000).catch(() => false))) {
        next = "unsupported";
      } else if (Notification.permission === "denied") next = "denied";
      else if (Notification.permission === "granted") {
        // الإذن متسمح: بنجيب التوكن ونبعته تاني (upsert)، ده بيصلّح أي اشتراك اتفقد
        try {
          const fcmToken = await withTimeout(getFcmToken(), 8_000);
          const save = kind === "order" ? subscribeTrackPush : subscribePortalPush;
          await withTimeout(save(token, fcmToken), 8_000);
          next = "enabled";
        } catch {
          next = "idle";
        }
      } else next = "idle";
      if (cancelled) return;
      setStatus(next);
      reportPushStatus(token, statusFor(next)).catch(() => {});

      if (presentation !== "banner" && (next === "idle" || next === "ios-install")) {
        let dismissed = false;
        try {
          dismissed = localStorage.getItem(dismissKey) === "1";
        } catch {
          // ignore
        }
        if (!dismissed) {
          window.setTimeout(() => {
            if (!cancelled) setSheetOpen(true);
          }, 2000);
        }
      }
    }
    check();
    return () => {
      cancelled = true;
    };
  }, [vapidKey, dismissKey, token, kind, presentation]);

  // لو الصفحة مفتوحة والإشعار جه، بنعرضه بنفسنا (الـ service worker مش بيعرض في الحالة دي)
  useEffect(() => {
    if (status !== "enabled") return;
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    watchForegroundMessages((data) => {
      if (Notification.permission !== "granted") return;
      navigator.serviceWorker.getRegistration(FCM_SW_PATH).then((reg) => {
        reg?.showNotification(data.title || labName, {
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
  }, [status, labName]);

  function snooze() {
    setSheetOpen(false);
    try {
      localStorage.setItem(dismissKey, "1");
    } catch {
      // ignore
    }
  }

  function enable() {
    startTransition(async () => {
      setMessage(null);
      // المتصفح قافلها: بنعرض الخطوات على طول بدل ما الزرار يلف ويرجع من غير رسالة
      if (notificationsBlocked()) {
        setStatus("denied");
        setSheetOpen(false);
        setMessage(`${DENIED_TITLE}. اتبع الخطوات تحت عشان تفتحها.`);
        reportPushStatus(token, "denied").catch(() => {});
        return;
      }
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          const next = permission === "denied" ? "denied" : "idle";
          setStatus(next);
          reportPushStatus(token, statusFor(next)).catch(() => {});
          setMessage(
            permission === "denied"
              ? `${DENIED_TITLE}. اتبع الخطوات تحت عشان تفتحها.`
              : "ما اخترتش «سماح». اضغط الزرار تاني واختار «سماح» من رسالة المتصفح.",
          );
          setSheetOpen(false);
          return;
        }
        const fcmToken = await withTimeout(getFcmToken(), 12_000);
        const save = kind === "order" ? subscribeTrackPush : subscribePortalPush;
        const result = await withTimeout(save(token, fcmToken), 12_000);
        if (!result.ok) {
          setMessage(result.error ?? "حصلت مشكلة.");
          return;
        }
        setStatus("enabled");
        setSheetOpen(false);
        reportPushStatus(token, "enabled").catch(() => {});
        const reg = await navigator.serviceWorker.getRegistration(FCM_SW_PATH);
        reg?.showNotification(labName, {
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

  // الدكتور غيّر الإذن بإيده من إعدادات المتصفح: بنتحقق ولو اتسمح بنفعّل على طول
  function recheck() {
    const permission = "Notification" in window ? Notification.permission : "denied";
    if (permission === "granted") {
      enable();
      return;
    }
    if (permission === "default") {
      enable();
      return;
    }
    setMessage("لسه متقفلة. اتبع الخطوات اللي فوق، وبعدين اضغط تحقق تاني.");
  }

  if (status === "checking") return null;

  return (
    <>
      {presentation === "banner" && (status === "idle" || status === "ios-install") ? (
        <div className="no-print mx-4 mt-3 flex items-center justify-between gap-3 rounded-xl bg-h-fffaeb px-3 py-2 text-[13px]">
          <button type="button" onClick={() => setSheetOpen(true)} className="font-medium text-warn">
            فعّل الإشعارات عشان يوصلك تحديث الطلبات
          </button>
          <button type="button" onClick={snooze} className="shrink-0 text-muted">
            إخفاء
          </button>
        </div>
      ) : (
        <InlineStatus
          status={status}
          enabledText={copy.enabled}
          platform={platform}
          onOpen={() => setSheetOpen(true)}
          onRecheck={recheck}
          pending={pending}
          message={message}
        />
      )}

      {sheetOpen && (status === "idle" || status === "ios-install") ? (
        <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/30 sm:items-center" onClick={snooze}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="push-sheet-title"
            className="w-full max-w-md rounded-t-3xl bg-h-ffffff p-6 pb-8 shadow-2xl sm:rounded-3xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-h-e6f4f3 text-h-0f6e6b">
                <BellRing className="size-7" />
              </span>
              <button type="button" onClick={snooze} aria-label="إغلاق" className="rounded-full p-1.5 text-h-667085 hover:bg-h-f2f4f7">
                <X className="size-5" />
              </button>
            </div>

            <h2 id="push-sheet-title" className="mt-4 text-xl font-bold text-[#0b2e2d]">
              {copy.title}
            </h2>
            <p className="mt-2 text-[15px] leading-7 text-h-3e4948">{copy.text}</p>

            {status === "ios-install" ? (
              <ol className="mt-4 space-y-2 rounded-2xl bg-h-f6f7f9 p-4 text-[14px] text-h-3e4948">
                <li className="flex items-center gap-2">
                  <Share className="size-4 shrink-0 text-h-0f6e6b" /> اضغط زرار المشاركة في Safari تحت.
                </li>
                <li className="flex items-center gap-2">
                  <SquarePlus className="size-4 shrink-0 text-h-0f6e6b" /> اختار «Add to Home Screen».
                </li>
                <li className="flex items-center gap-2">
                  <BellRing className="size-4 shrink-0 text-h-0f6e6b" /> افتح الصفحة من الأيقونة الجديدة، وفعّل الإشعارات.
                </li>
              </ol>
            ) : null}

            {message ? <p className="mt-3 text-[13px] text-h-b42318">{message}</p> : null}

            <div className="mt-6 flex flex-col gap-2">
              {status === "idle" ? (
                <button
                  type="button"
                  onClick={enable}
                  disabled={pending}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-h-0f6e6b text-[15px] font-semibold text-white transition-colors hover:bg-[#0b2e2d] disabled:opacity-60"
                >
                  <BellRing className="size-5" />
                  {pending ? "جاري التفعيل..." : "فعّل الإشعارات"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={snooze}
                className="h-11 rounded-xl text-[14px] font-medium text-h-667085 hover:bg-h-f2f4f7"
              >
                {status === "ios-install" ? "تمام" : "مش دلوقتي"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function InlineStatus({
  status,
  enabledText,
  platform,
  onOpen,
  onRecheck,
  pending,
  message,
}: {
  status: Exclude<Status, "checking">;
  enabledText: string;
  platform: Platform;
  onOpen: () => void;
  onRecheck: () => void;
  pending: boolean;
  message: string | null;
}) {
  if (status === "enabled") {
    return (
      <p className="inline-flex items-center gap-2 text-[13px] font-medium text-h-067647">
        <BellRing className="size-4" /> {enabledText}
      </p>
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
          onClick={onRecheck}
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

  if (status === "unsupported") {
    return <p className="text-[13px] text-h-667085">الإشعارات مش متاحة على المتصفح ده.</p>;
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-h-0f6e6b px-4 text-sm font-medium text-white transition-colors hover:bg-[#0b2e2d]"
      >
        <BellRing className="size-4" />
        {status === "ios-install" ? "إزاي أفعّل الإشعارات على iPhone" : "فعّل الإشعارات"}
      </button>
      {message ? <p className="text-[13px] text-h-b42318">{message}</p> : null}
    </div>
  );
}

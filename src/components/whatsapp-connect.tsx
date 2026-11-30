"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { connectWhatsapp, disconnectWhatsapp } from "@/app/(app)/whatsapp/actions";
import { ConfirmDelete } from "@/components/confirm-delete";
import { buttonClass } from "@/components/ui";
import type { ActionState } from "@/lib/action-state";

type FbLoginResponse = { authResponse?: { code?: string } };
type FbSdk = {
  init: (options: { appId: string; autoLogAppEvents: boolean; xfbml: boolean; version: string }) => void;
  login: (callback: (response: FbLoginResponse) => void, options: Record<string, unknown>) => void;
};

declare global {
  interface Window {
    FB?: FbSdk;
    fbAsyncInit?: () => void;
  }
}

type SignupInfo = { wabaId: string; phoneNumberId: string };

export function WhatsappConnect({
  appId,
  configId,
  connected,
  phone,
}: {
  appId: string | undefined;
  configId: string | undefined;
  connected: boolean;
  phone: string | null;
}) {
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState<ActionState>(null);
  const [pending, startTransition] = useTransition();
  const signupRef = useRef<SignupInfo | null>(null);

  // نافذة Meta بتبعت رقم الحساب والـ WABA في رسالة منفصلة
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!event.origin.endsWith("facebook.com")) return;
      let data: unknown = event.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      const payload = data as {
        type?: string;
        event?: string;
        data?: { waba_id?: string; phone_number_id?: string };
      };
      if (payload?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (payload.event === "FINISH" && payload.data?.waba_id && payload.data.phone_number_id) {
        signupRef.current = { wabaId: payload.data.waba_id, phoneNumberId: payload.data.phone_number_id };
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!appId) return;
    if (window.FB) {
      setReady(true);
      return;
    }
    window.fbAsyncInit = () => {
      window.FB?.init({ appId, autoLogAppEvents: true, xfbml: false, version: "v21.0" });
      setReady(true);
    };
    const script = document.createElement("script");
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.async = true;
    script.crossOrigin = "anonymous";
    document.body.appendChild(script);
  }, [appId]);

  function launch() {
    if (!window.FB || !configId) return;
    setMessage(null);
    signupRef.current = null;
    window.FB.login(
      (response) => {
        const code = response.authResponse?.code;
        if (!code) {
          setMessage({ error: "الربط اتلغى أو ماكملش." });
          return;
        }
        startTransition(async () => {
          // لو رسالة الرقم وصلت بعد الكود، نستنى شوية قبل ما نقول إنها ناقصة
          for (let i = 0; i < 20 && !signupRef.current; i += 1) {
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          const info = signupRef.current;
          if (!info) {
            setMessage({ error: "مقدرناش نقرأ بيانات الرقم من Meta. جرّب تاني." });
            return;
          }
          const result = await connectWhatsapp({ code, wabaId: info.wabaId, phoneNumberId: info.phoneNumberId });
          setMessage(result);
        });
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {}, sessionInfoVersion: "3" },
      },
    );
  }

  const metaReady = Boolean(appId && configId);

  return (
    <div className="space-y-4">
      {connected ? (
        <p>
          الرقم المربوط:{" "}
          <span dir="ltr" className="font-semibold">
            {phone ?? "—"}
          </span>
        </p>
      ) : (
        <p className="text-muted">لسه مفيش رقم مربوط للمعمل.</p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={launch}
          disabled={!ready || pending || !metaReady}
          className={buttonClass("primary")}
        >
          {pending ? "جاري الربط..." : connected ? "ربط رقم تاني" : "ربط الواتساب"}
        </button>
        {connected ? (
          <ConfirmDelete
            action={async () => {
              setMessage(await disconnectWhatsapp());
            }}
            fields={{}}
            triggerLabel="فصل الرقم"
            title="فصل رقم الواتساب؟"
            description="رسائل الواتساب التلقائية (تحديث الحالة والتذكيرات) هتقف لحد ما تربط رقم تاني. تقدر تربط نفس الرقم تاني في أي وقت."
            confirmLabel="نعم، افصل الرقم"
          />
        ) : null}
      </div>

      {!metaReady ? (
        <p className="text-sm text-warn">إعدادات Meta ناقصة (NEXT_PUBLIC_META_APP_ID و NEXT_PUBLIC_META_CONFIG_ID).</p>
      ) : null}
      {message?.error ? <p className="text-sm text-danger">{message.error}</p> : null}
      {message?.ok ? <p className="text-sm text-ok">{message.ok}</p> : null}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { PUSH_TOKEN_KEY } from "@/lib/push-env";

// حقل مخفي جوّه فورم تسجيل الخروج: بيبعت توكن إشعارات الجهاز ده عشان السيرفر يمسحه،
// وبعد الإرسال بنمسح التوكن من الجهاز. الجهاز اللي خرج منه موظف ما يفضلش يستقبل إشعاراته.
export function PushTokenField() {
  const [token, setToken] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      setToken(localStorage.getItem(PUSH_TOKEN_KEY) ?? "");    } catch {
      // ignore
    }
    const form = ref.current?.form;
    if (!form) return;
    const clear = () => {
      try {
        localStorage.removeItem(PUSH_TOKEN_KEY);
      } catch {
        // ignore
      }
    };
    form.addEventListener("submit", clear);
    return () => form.removeEventListener("submit", clear);
  }, []);

  return <input ref={ref} type="hidden" name="push_token" value={token} readOnly />;
}

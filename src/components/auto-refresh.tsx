"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// بيحدّث بيانات الصفحة كل فترة (والتبويب ظاهر) من غير ما المستخدم يعمل Refresh
export function AutoRefresh({ everySeconds = 30 }: { everySeconds?: number }) {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, everySeconds * 1000);
    return () => clearInterval(timer);
  }, [router, everySeconds]);

  return null;
}

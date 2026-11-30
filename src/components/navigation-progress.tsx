"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const [bar, setBar] = useState(false);
  const [overlay, setOverlay] = useState(false);
  const currentRef = useRef(routeKey);
  const overlayTimer = useRef<number | null>(null);

  function clearTimers() {
    if (overlayTimer.current) window.clearTimeout(overlayTimer.current);
    overlayTimer.current = null;
  }

  function begin(raw: string) {
    let next: URL;
    try {
      next = new URL(raw, window.location.href);
    } catch {
      return;
    }
    if (next.origin !== window.location.origin) return;
    const nextKey = `${next.pathname}?${next.searchParams.toString()}`;
    if (nextKey === currentRef.current) return;
    clearTimers();
    setBar(true);
    setOverlay(false);
    // الغطا الكامل بس لو الطلب اتأخر، عشان التنقل السريع متحسّوش بطيء
    overlayTimer.current = window.setTimeout(() => setOverlay(true), 350);
  }

  useEffect(() => {
    if (currentRef.current === routeKey) return;
    currentRef.current = routeKey;
    clearTimers();
    setBar(false);
    setOverlay(false);
  }, [routeKey]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      begin(anchor.href);
    };

    const onPop = () => begin(window.location.href);

    const originalPush = history.pushState.bind(history);
    const originalReplace = history.replaceState.bind(history);
    const readHistoryUrl = (url: string | URL | null | undefined) => {
      if (typeof url === "string" && url) begin(url);
      else if (url instanceof URL) begin(url.href);
    };
    history.pushState = (data, unused, url) => {
      readHistoryUrl(url);
      return originalPush(data, unused, url);
    };
    history.replaceState = (data, unused, url) => {
      readHistoryUrl(url);
      return originalReplace(data, unused, url);
    };

    document.addEventListener("click", onClick);
    window.addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("popstate", onPop);
      history.pushState = originalPush;
      history.replaceState = originalReplace;
      clearTimers();
    };
  }, []);

  if (!bar) return null;

  return (
    <div className="no-print pointer-events-none">
      <div className="fixed inset-x-0 top-0 z-[80] h-1 overflow-hidden bg-brand/20">
        <div className="h-full w-1/3 animate-[nav-progress_1.1s_ease-in-out_infinite] rounded-full bg-brand" />
      </div>
      {overlay ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-page/45">
          <div className="flex items-center gap-3 rounded-xl border border-line bg-h-ffffff px-4 py-3 shadow-lg">
            <Loader2 className="size-5 animate-spin text-brand" />
            <span className="text-sm font-medium">جاري التحميل</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

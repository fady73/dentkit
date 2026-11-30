"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Inbox, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DOCTOR_REQUESTS_HREF } from "@/lib/doctor-requests-url";
import { newOrderToastTitle } from "@/lib/lab-page-orders";
import { labPageActivity } from "@/app/(app)/orders/request-actions";

const FALLBACK_REFRESH_MS = 60_000;
const TOAST_MS = 10_000;
/** الإشارة بتوصل لحظة تسجيل الطلب، والتحويل لأوردر بياخد لحظة بعدها */
const SETTLE_MS = 1500;
const LIVE_PATHS = ["/orders", "/today"];

type Toast = { title: string; href: string; action: string };

// طلبات صفحة المعمل بتنزل أوردرات لوحدها وبتظهر لحظيًا (Supabase Realtime على lab_request_pings من 046).
// الإشارة صف واحد لكل معمل من غير أي بيانات دكتور، والتفاصيل (اسم الدكتور بس، من غير موبايل) بتيجي من السيرفر.
// لو الاتصال وقع (أو 046 لسه ما اتطبقتش) صفحة الطلبات بتتحدّث كل دقيقة.
export function RequestsRealtime({ labId }: { labId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [toast, setToast] = useState<Toast | null>(null);
  const connected = useRef(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const since = useRef(new Date().toISOString());
  const pending = useRef<number | null>(null);
  const livePage = LIVE_PATHS.includes(pathname);

  useEffect(() => {
    const supabase = createClient();
    let alive = true;

    const show = (next: Toast) => {
      setToast(next);
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setToast(null), TOAST_MS);
    };

    const check = async () => {
      try {
        const activity = await labPageActivity(since.current);
        if (!alive) return;
        const previous = pending.current;
        pending.current = activity.pending;
        if (activity.latest) {
          since.current = activity.latest.at;
          show({ title: newOrderToastTitle(activity.latest.doctorName), href: `/orders/${activity.latest.orderId}`, action: "افتح الطلب" });
        } else if (previous !== null && activity.pending > previous) {
          show({ title: "طلب من صفحة المعمل محتاج مراجعة", href: DOCTOR_REQUESTS_HREF, action: "راجعه" });
        }
      } catch {
        // التوست مش ضروري: الـ refresh كفاية
      }
      router.refresh();
    };

    void labPageActivity(since.current)
      .then((activity) => {
        if (alive && pending.current === null) pending.current = activity.pending;
      })
      .catch(() => undefined);

    const onPing = () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
      settleTimer.current = setTimeout(() => void check(), SETTLE_MS);
    };
    const channel = supabase
      .channel(`lab-request-pings-${labId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "lab_request_pings", filter: `lab_id=eq.${labId}` }, onPing)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "lab_request_pings", filter: `lab_id=eq.${labId}` }, onPing)
      .subscribe((status) => {
        connected.current = status === "SUBSCRIBED";
      });
    return () => {
      alive = false;
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (settleTimer.current) clearTimeout(settleTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [labId, router]);

  useEffect(() => {
    if (!livePage) return;
    const interval = setInterval(() => {
      if (!connected.current && document.visibilityState === "visible") router.refresh();
    }, FALLBACK_REFRESH_MS);
    return () => clearInterval(interval);
  }, [livePage, router]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-20 start-4 z-[90] flex max-w-sm items-start gap-3 rounded-xl border border-line bg-h-ffffff p-4 shadow-lg"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-h-e6f4f3 text-brand">
        <Inbox size={20} />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{toast.title}</p>
        <Link href={toast.href} onClick={() => setToast(null)} className="mt-1 inline-block text-[13px] font-medium text-brand">
          {toast.action}
        </Link>
      </div>
      <button type="button" onClick={() => setToast(null)} aria-label="إغلاق" className="text-muted hover:text-ink">
        <X size={16} />
      </button>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatEGP } from "@/lib/domain/billing";

const FALLBACK_REFRESH_MS = 60_000;
const TOAST_MS = 10_000;

type ClaimInsert = { doctor_id?: string; amount?: number | string };

// إشعار لحظي للمالك لما تحويل جديد يوصل (Supabase Realtime على payment_claims).
// الـ RLS بتمنع الفني من استقبال أي حدث، وبيتركّب في الـ layout للمالك بس.
// لو الاتصال وقع بنرجع لتحديث كل دقيقة، والـ badge في السايدبار بييجي من الداتابيز في كل الأحوال.
export function TransfersRealtime({ labId }: { labId: string }) {
  const router = useRouter();
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const connected = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = createClient();
    let alive = true;

    const channel = supabase
      .channel(`payment-claims-${labId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "payment_claims", filter: `lab_id=eq.${labId}` },
        async (payload) => {
          const claim = payload.new as ClaimInsert;
          let who = "دكتور";
          if (claim.doctor_id) {
            const { data } = await supabase.from("doctors").select("name").eq("id", claim.doctor_id).maybeSingle();
            if (data?.name) who = `د. ${data.name}`;
          }
          if (!alive) return;
          const amount = Number(claim.amount);
          const text = `تحويل جديد من ${who}${Number.isFinite(amount) && amount > 0 ? `: ${formatEGP(amount)}` : ""}`;
          setToast({ id: Date.now(), text });
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setToast(null), TOAST_MS);
          router.refresh();
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "payment_claims", filter: `lab_id=eq.${labId}` },
        () => router.refresh(),
      )
      .subscribe((status) => {
        connected.current = status === "SUBSCRIBED";
      });

    const interval = setInterval(() => {
      if (!connected.current && document.visibilityState === "visible") router.refresh();
    }, FALLBACK_REFRESH_MS);

    return () => {
      alive = false;
      clearInterval(interval);
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [labId, router]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-4 start-4 z-[90] flex max-w-sm items-start gap-3 rounded-xl border border-line bg-h-ffffff p-4 shadow-lg"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-h-fffaeb text-warn">
        <Banknote size={20} />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{toast.text}</p>
        <Link
          href="/payments/transfers?status=pending"
          onClick={() => setToast(null)}
          className="mt-1 inline-block text-[13px] font-medium text-brand"
        >
          راجعه دلوقتي
        </Link>
      </div>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label="إغلاق"
        className="text-muted hover:text-ink"
      >
        <X size={16} />
      </button>
    </div>
  );
}

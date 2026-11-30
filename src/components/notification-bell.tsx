"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellOff, CheckCheck } from "lucide-react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { NotificationIcon } from "@/components/notification-icon";
import { BELL_LIMIT, relativeTime, targetUrl, type NotificationItem } from "@/lib/notification-view";
import { markNotificationsSeen } from "@/app/(app)/notifications/actions";

/** تابات نفس المتصفح بتبلغ بعض لما الإشعارات تتقري (أسرع من Realtime وبيشتغل لو Realtime واقع) */
const SYNC_CHANNEL = "dentkit-notifications";

function broadcastSeen() {
  try {
    const channel = new BroadcastChannel(SYNC_CHANNEL);
    channel.postMessage({ type: "seen" });
    channel.close();
  } catch {
    // متصفح قديم: Realtime هيحدّث التابات التانية
  }
}

const COLUMNS = "id, kind, title, body, url, read_at, created_at";
const FALLBACK_SYNC_MS = 60_000;
const DEBOUNCE_MS = 300;

// جرس الإشعارات في الهيدر: عدّاد غير المقروء + قايمة آخر الإشعارات. بيتحدّث لحظيًا (Supabase Realtime على lab_notifications،
// والـ RLS بتخلّي كل مستخدم يستلم إشعاراته هو بس). الأحداث بنعتبرها "إشارة" وبنعيد القراءة من الداتابيز، من غير ما نعتمد على شكل الـ payload.
// لو الاتصال وقع بنسحب العدّاد كل دقيقة وعند الرجوع للتاب.
export function NotificationBell({
  userId,
  initialCount,
  hidden,
}: {
  userId: string;
  initialCount: number;
  /** أنواع المستخدم قافل ظهورها في التطبيق (in_app = false) */
  hidden: string[];
}) {
  const router = useRouter();
  const [count, setCount] = useState(initialCount);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);
  const connected = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hiddenKey = hidden.join(",");

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  // السيرفر بعت عدد جديد (بعد "علّم الكل كمقروء" أو التنقل): الحالة المحلية تمشي وراه بدل ما تفضل على القديم
  useEffect(() => {
    setCount(initialCount);
  }, [initialCount]);

  const syncCount = useCallback(async () => {
    const supabase = createClient();
    let query = supabase
      .from("lab_notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("read_at", null);
    if (hiddenKey) query = query.not("kind", "in", `(${hiddenKey})`);
    const { count: next, error } = await query;
    if (!error) setCount(next ?? 0);
  }, [userId, hiddenKey]);

  const syncItems = useCallback(async (): Promise<NotificationItem[] | null> => {
    const supabase = createClient();
    let query = supabase
      .from("lab_notifications")
      .select(COLUMNS)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(BELL_LIMIT);
    if (hiddenKey) query = query.not("kind", "in", `(${hiddenKey})`);
    const { data, error } = await query;
    if (error) {
      setFailed(true);
      return null;
    }
    setFailed(false);
    const rows = (data ?? []) as NotificationItem[];
    setItems(rows);
    return rows;
  }, [userId, hiddenKey]);

  useEffect(() => {
    const supabase = createClient();
    const schedule = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void syncCount();
        if (openRef.current) void syncItems();
      }, DEBOUNCE_MS);
    };

    const channel = supabase
      .channel(`lab-notifications-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "lab_notifications", filter: `user_id=eq.${userId}` }, schedule)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "lab_notifications", filter: `user_id=eq.${userId}` }, schedule)
      .subscribe((status) => {
        connected.current = status === "SUBSCRIBED";
      });

    const interval = setInterval(() => {
      if (!connected.current && document.visibilityState === "visible") void syncCount();
    }, FALLBACK_SYNC_MS);
    let tabs: BroadcastChannel | null = null;
    try {
      tabs = new BroadcastChannel(SYNC_CHANNEL);
      tabs.onmessage = () => schedule();
    } catch {
      tabs = null;
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncCount();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearInterval(interval);
      tabs?.close();
      document.removeEventListener("visibilitychange", onVisible);
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [userId, syncCount, syncItems]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // فتح القايمة = الإشعارات اللي ظهرت فيها اتشافت: بتتعلّم مقروءة (server action) والعدّاد بيقل على طول.
  // النقطة "جديد" بتفضل ظاهرة لحد ما القايمة تتقفل عشان المستخدم يعرف إيه الجديد.
  async function markShown(rows: NotificationItem[]) {
    const unseen = rows.filter((row) => !row.read_at).map((row) => row.id);
    if (!unseen.length) return;
    setCount((value) => Math.max(0, value - unseen.length));
    const result = await markNotificationsSeen(unseen).catch(() => ({ ok: false, marked: 0 }));
    if (result.ok) broadcastSeen();
    void syncCount();
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      void syncItems().then((rows) => {
        if (rows) void markShown(rows);
      });
    } else {
      // القايمة اتقفلت: اللي اتعلّم مقروء يبان مقروء المرة الجاية
      setItems((prev) => prev?.map((row) => (row.read_at ? row : { ...row, read_at: new Date().toISOString() })) ?? prev);
    }
  }

  async function openItem(item: NotificationItem) {
    setOpen(false);
    if (!item.read_at) {
      const readAt = new Date().toISOString();
      setItems((prev) => prev?.map((row) => (row.id === item.id ? { ...row, read_at: readAt } : row)) ?? prev);
      setCount((value) => Math.max(0, value - 1));
      void createClient()
        .from("lab_notifications")
        .update({ read_at: readAt })
        .eq("id", item.id)
        .is("read_at", null)
        .then(() => {
          broadcastSeen();
          void syncCount();
        });
    }
    router.push(targetUrl(item.url));
  }

  async function markAll() {
    const readAt = new Date().toISOString();
    setItems((prev) => prev?.map((row) => (row.read_at ? row : { ...row, read_at: readAt })) ?? prev);
    setCount(0);
    await createClient().from("lab_notifications").update({ read_at: readAt }).eq("user_id", userId).is("read_at", null);
    broadcastSeen();
    void syncCount();
  }

  const label = count > 0 ? `الإشعارات (${count} غير مقروء)` : "الإشعارات";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        title={label}
        className="relative flex size-11 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-ink"
      >
        <Bell size={20} />
        {count > 0 ? (
          <span className="absolute end-1 top-1 flex min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] font-semibold leading-[18px] text-white">
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="آخر الإشعارات"
          className="fixed inset-x-3 top-[68px] z-[80] overflow-hidden rounded-xl border border-line bg-h-ffffff shadow-xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <p className="text-sm font-semibold">الإشعارات</p>
            {count > 0 ? (
              <button type="button" onClick={markAll} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brand">
                <CheckCheck size={15} />
                تعليم الكل كمقروء
              </button>
            ) : null}
          </div>

          <div className="max-h-[min(70vh,420px)] overflow-y-auto">
            {items === null && !failed ? (
              <p className="px-4 py-10 text-center text-sm text-muted">لحظة...</p>
            ) : failed ? (
              <p className="px-4 py-10 text-center text-sm text-danger">ما قدرناش نحمّل الإشعارات. جرّب تاني.</p>
            ) : items && items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <BellOff size={22} className="text-muted" />
                <p className="text-sm font-medium">مفيش إشعارات لسه</p>
                <p className="text-[13px] text-muted">أي حاجة جديدة بتخصّك هتظهر هنا.</p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {items?.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => void openItem(item)}
                      className={clsx(
                        "flex w-full items-start gap-3 px-4 py-3 text-start transition-colors hover:bg-h-f9fafb",
                        !item.read_at && "bg-h-e6f4f3/40",
                      )}
                    >
                      <NotificationIcon kind={item.kind} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className={clsx("text-sm leading-6", item.read_at ? "font-medium" : "font-semibold")}>{item.title}</span>
                          {!item.read_at ? <span className="mt-2 size-2 shrink-0 rounded-full bg-brand" aria-label="غير مقروء" /> : null}
                        </span>
                        {item.body ? <span className="mt-0.5 line-clamp-2 block text-[13px] leading-5 text-muted">{item.body}</span> : null}
                        <span className="mt-1 block text-xs text-h-98a2b3">{relativeTime(item.created_at)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-line px-4 py-2.5 text-center">
            <Link href="/notifications" onClick={() => setOpen(false)} className="text-[13px] font-medium text-brand">
              كل الإشعارات والإعدادات
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

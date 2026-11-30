// قراءة إشعارات التطبيق للمستخدم الحالي (بجلسته هو، فالـ RLS هي اللي بتحمي: إشعاراتي أنا بس).
// لو migration 040 لسه ما اتطبقتش الدوال دي بترجّع فاضي بدل ما تكسر الصفحة.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isNotifyKind } from "@/lib/notify-templates";
import { hiddenKinds, type NotificationItem, type PrefRow } from "@/lib/notification-view";

export const NOTIFICATION_COLUMNS = "id, kind, title, body, url, read_at, created_at";

/** نخلّي بس أسماء الأنواع المعروفة قبل ما تدخل في فلتر (مفيش نص حر من الداتابيز في الاستعلام) */
export function safeHidden(hidden: readonly string[]): string[] {
  return hidden.filter(isNotifyKind);
}

export async function loadPrefs(supabase: SupabaseClient, userId: string): Promise<PrefRow[]> {
  const { data, error } = await supabase.from("notification_prefs").select("kind, push, in_app").eq("user_id", userId);
  if (error) return [];
  return (data ?? []) as PrefRow[];
}

export async function loadHiddenKinds(supabase: SupabaseClient, userId: string): Promise<string[]> {
  return safeHidden(hiddenKinds(await loadPrefs(supabase, userId)));
}

export async function countUnread(supabase: SupabaseClient, userId: string, hidden: readonly string[]): Promise<number> {
  let query = supabase
    .from("lab_notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  const kinds = safeHidden(hidden);
  if (kinds.length > 0) query = query.not("kind", "in", `(${kinds.join(",")})`);
  const { count, error } = await query;
  return error ? 0 : (count ?? 0);
}

export type NotificationPage = { items: NotificationItem[]; hasMore: boolean; error: boolean };

export async function loadNotificationPage(
  supabase: SupabaseClient,
  userId: string,
  options: { hidden: readonly string[]; limit: number; before?: string | null; unreadOnly?: boolean },
): Promise<NotificationPage> {
  let query = supabase
    .from("lab_notifications")
    .select(NOTIFICATION_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(options.limit + 1);
  if (options.unreadOnly) query = query.is("read_at", null);
  if (options.before && !Number.isNaN(Date.parse(options.before))) query = query.lt("created_at", options.before);
  const kinds = safeHidden(options.hidden);
  if (kinds.length > 0) query = query.not("kind", "in", `(${kinds.join(",")})`);

  const { data, error } = await query;
  if (error) return { items: [], hasMore: false, error: true };
  const rows = (data ?? []) as NotificationItem[];
  return { items: rows.slice(0, options.limit), hasMore: rows.length > options.limit, error: false };
}

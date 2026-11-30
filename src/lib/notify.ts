// محرك إشعارات المعمل (للسيرفر بس): notifyLab بيسجّل الإشعارات في lab_notifications، و dispatchPending بيبعتها push.
// أي فشل هنا بيتسجّل في اللوج بس: الإشعار عمره ما يوقّف العملية الأساسية (طلب، دفع، تغيير كلمة مرور...).
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { isPushConfigured, labHasFeature, sendToTokens, type TokenTarget } from "@/lib/push";
import type { FeatureKey } from "@/lib/plans";
import { DOCTOR_REQUESTS_HREF } from "@/lib/doctor-requests-url";
import type { PrefRow, ProfileRow } from "@/lib/notify-recipients";
import {
  planRows,
  runDispatch,
  type DispatchOptions,
  type DispatchPorts,
  type DispatchSummary,
  type FinishPatch,
  type NotificationInsert,
  type NotificationRow,
  type NotifyInput,
  type RecipientRow,
} from "@/lib/notify-core";

export type { NotifyInput } from "@/lib/notify-core";

const PROFILE_COLUMNS = "id, lab_id, role, active, archived_at";

export type NotifyResult = {
  ok: boolean;
  /** صفوف اتسجلت فعلًا (من غير المكرر) */
  inserted: number;
  /** عدد المستلمين بعد القواعد والتفضيلات */
  recipients: number;
  skipped?: string;
  error?: string;
};

// بيحاول الدفعة كلها مرة، ولو فشلت (مستلم مرفوض مثلًا) بيحاول كل صف لوحده عشان الباقي يوصل
async function insertRows(admin: SupabaseClient, rows: NotificationInsert[]): Promise<number> {
  if (rows.length === 0) return 0;
  const options = { onConflict: "user_id,dedupe_key", ignoreDuplicates: true } as const;
  const batch = await admin.from("lab_notifications").upsert(rows, options).select("id");
  if (!batch.error) return batch.data?.length ?? 0;

  console.error("[notify] insert batch", batch.error.message);
  let inserted = 0;
  for (const row of rows) {
    const one = await admin.from("lab_notifications").upsert(row, options).select("id");
    if (one.error) console.error("[notify] insert row", row.kind, one.error.message);
    else inserted += one.data?.length ?? 0;
  }
  return inserted;
}

async function loadProfiles(admin: SupabaseClient, labId: string): Promise<ProfileRow[]> {
  const { data, error } = await admin.from("profiles").select(PROFILE_COLUMNS).eq("lab_id", labId);
  if (error) throw new Error(`profiles: ${error.message}`);
  return (data ?? []) as ProfileRow[];
}

async function loadPrefs(admin: SupabaseClient, userIds: string[], kind: string): Promise<PrefRow[]> {
  if (userIds.length === 0) return [];
  const { data, error } = await admin
    .from("notification_prefs")
    .select("user_id, kind, push, in_app")
    .in("user_id", userIds)
    .eq("kind", kind);
  // التفضيلات مش ضرورية: لو مش متاحة بنفترض إن كل حاجة مفعّلة
  if (error) {
    console.error("[notify] prefs", error.message);
    return [];
  }
  return (data ?? []) as PrefRow[];
}

function scheduleDispatch(): void {
  const run = async () => {
    try {
      await dispatchPending();
    } catch (error) {
      console.error("[notify] dispatch", error instanceof Error ? error.message : error);
    }
  };
  try {
    // بعد ما الرد يترد (من غير ما نأخّر المستخدم)
    after(run);
  } catch {
    // برا نطاق طلب (سكريبت أو اختبار): نشغّله في الخلفية ومن غير انتظار
    void run();
  }
}

/**
 * بيسجّل إشعار لمستلمي الحدث (حسب النوع والتفضيلات) وبيبدأ إرساله في الخلفية. ما بيرميش أبدًا.
 * deliver: "none" لو عايز تسجّل من غير ما تبعت دلوقتي (الـ cron هيبعت).
 */
export async function notifyLab(input: NotifyInput, options: { deliver?: "after" | "none" } = {}): Promise<NotifyResult> {
  try {
    if (!hasAdminKey()) return { ok: false, inserted: 0, recipients: 0, skipped: "no_admin_key" };
    const admin = createAdminClient();

    const profiles = await loadProfiles(admin, input.labId);
    const candidateIds = profiles.map((p) => p.id);
    const prefs = await loadPrefs(admin, candidateIds, input.kind);
    const rows = planRows(input, profiles, prefs);
    if (rows.length === 0) return { ok: true, inserted: 0, recipients: 0 };

    const inserted = await insertRows(admin, rows);
    if (inserted > 0 && rows.some((r) => r.push_state === "pending") && options.deliver !== "none") scheduleDispatch();
    return { ok: true, inserted, recipients: rows.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[notify] notifyLab", input.kind, message);
    return { ok: false, inserted: 0, recipients: 0, error: message.slice(0, 200) };
  }
}

// ===== الإرسال =====

function dispatchPorts(admin: SupabaseClient): DispatchPorts {
  return {
    configured: () => isPushConfigured(),

    async claim(limit) {
      const { data, error } = await admin.rpc("lab_notifications_claim", { p_limit: limit });
      if (error) throw new Error(`claim: ${error.message}`);
      return (data ?? []) as NotificationRow[];
    },

    async recipient(userId) {
      const { data } = await admin.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle();
      return (data as RecipientRow | null) ?? null;
    },

    async pushEnabled(userId, kind) {
      const { data } = await admin
        .from("notification_prefs")
        .select("push")
        .eq("user_id", userId)
        .eq("kind", kind)
        .maybeSingle();
      return (data as { push: boolean } | null)?.push ?? true;
    },

    async lab(labId) {
      const full = await admin.from("labs").select("plan, plan_expires_at, suspended_at").eq("id", labId).maybeSingle();
      if (!full.error) return full.data ?? null;
      // عمود suspended_at (035) لسه مش موجود
      const basic = await admin.from("labs").select("plan, plan_expires_at").eq("id", labId).maybeSingle();
      return basic.data ?? null;
    },

    hasFeature: (lab, feature) => labHasFeature(lab.plan, lab.plan_expires_at, feature as FeatureKey),

    async tokens(userId, labId) {
      const { data } = await admin
        .from("lab_push_tokens")
        .select("id, token")
        .eq("user_id", userId)
        .eq("lab_id", labId)
        .order("last_seen_at", { ascending: false })
        .limit(10);
      return ((data ?? []) as { id: string; token: string }[]).map(
        (t): TokenTarget => ({ table: "lab_push_tokens", id: t.id, token: t.token }),
      );
    },

    send: (targets, payload) => sendToTokens(admin, targets, payload),

    async finish(id, patch) {
      const { error } = await admin
        .from("lab_notifications")
        .update(finishColumns(patch))
        .eq("id", id)
        .eq("push_state", "pending");
      if (error) console.error("[notify] finish", error.message);
    },

    async fanOut(row) {
      const { data: techs } = await admin
        .from("profiles")
        .select(PROFILE_COLUMNS)
        .eq("lab_id", row.lab_id)
        .eq("role", "technician");
      const profiles = (techs ?? []) as ProfileRow[];
      const ids = profiles.map((p) => p.id);
      if (ids.length === 0) return 0;
      const prefs = await loadPrefs(admin, ids, "doctor_order");
      const rows = planRows(
        {
          labId: row.lab_id,
          kind: "doctor_order",
          title: row.title,
          body: row.body ?? undefined,
          url: row.url ?? DOCTOR_REQUESTS_HREF,
          refId: row.ref_id,
          dedupeKey: `doctor_order:${row.ref_id ?? row.id}`,
          recipients: ids,
        },
        profiles,
        prefs,
      );
      return insertRows(admin, rows);
    },

    now: () => Date.now(),
  };
}

function finishColumns(patch: FinishPatch): Record<string, unknown> {
  const now = new Date();
  switch (patch.state) {
    case "sent":
      return { push_state: "sent", pushed_at: now.toISOString(), push_error: null, push_claimed_at: null };
    case "skipped":
      return { push_state: "skipped", push_error: patch.reason, push_claimed_at: null };
    case "failed":
      return { push_state: "failed", push_error: patch.error, push_claimed_at: null };
    case "retry":
      return {
        push_state: "pending",
        push_error: patch.error,
        push_claimed_at: null,
        push_next_at: new Date(now.getTime() + patch.delaySeconds * 1000).toISOString(),
      };
  }
}

/** بيبعت الإشعارات المعلّقة (دفعات). ما بيرميش: أي مشكلة بترجع في skipped. */
export async function dispatchPending(options: DispatchOptions = {}): Promise<DispatchSummary> {
  const empty: DispatchSummary = { claimed: 0, sent: 0, skippedRows: 0, failed: 0, retry: 0 };
  try {
    if (!hasAdminKey()) return { ...empty, skipped: "no_admin_key" };
    return await runDispatch(dispatchPorts(createAdminClient()), options);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[notify] dispatchPending", message);
    return { ...empty, skipped: `error: ${message.slice(0, 160)}` };
  }
}

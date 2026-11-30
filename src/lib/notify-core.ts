// منطق إشعارات المعمل من غير داتابيز ولا شبكة (بيتوصّل بالـ ports في notify.ts)، عشان يتختبر بسهولة:
//  * planRows: بيحوّل حدث لصفوف lab_notifications (مين يستلم، النص، الرابط، مفتاح منع التكرار).
//  * processRow / runDispatch: بيبعت الصفوف المعلّقة (التحقق من المستلم والتفضيلات، التوكنات، إعادة المحاولة).
import type { PushPayload, SendSummary, TokenTarget } from "@/lib/push";
import {
  resolveRecipients,
  type PrefRow,
  type ProfileRow,
  type Recipient,
} from "@/lib/notify-recipients";
import {
  buildNotification,
  clip,
  isNotifyKind,
  isStaffKind,
  MAX_BODY,
  MAX_TITLE,
  safeInternalUrl,
  scrubSensitive,
  type NotificationContent,
  type NotifyKind,
  type NotifyParams,
} from "@/lib/notify-templates";

// ===== تحويل حدث لصفوف =====

export type NotifyInput = {
  labId: string;
  kind: NotifyKind;
  /** بيانات القالب (اسم الدكتور، رقم الطلب...) */
  params?: NotifyParams;
  /** بدل نص القالب (اختياري). بيتقص وبيتنضف زي القالب بالظبط. */
  title?: string;
  body?: string;
  /** رابط داخلي بس */
  url?: string;
  /** نفس المفتاح لنفس المستخدم = إشعار واحد بس (unique على user_id + dedupe_key) */
  dedupeKey?: string;
  /** اللي عمل الحدث: مبنبعتلوش */
  actorUserId?: string | null;
  includeActor?: boolean;
  /** مستلمين محددين (الفني اللي اتسندله الطلب، المستخدم اللي اتغيّرت كلمة مروره) */
  recipients?: readonly string[];
  /** الطلب أو الكيان المرتبط (uuid) */
  refId?: string | null;
};

export type NotificationInsert = {
  lab_id: string;
  user_id: string;
  kind: NotifyKind;
  title: string;
  body: string;
  ref_id: string | null;
  url: string;
  dedupe_key: string | null;
  push_state: "pending" | "skipped";
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_DEDUPE = 200;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export function planRows(
  input: NotifyInput,
  profiles: readonly ProfileRow[],
  prefs: readonly PrefRow[] = [],
): NotificationInsert[] {
  if (!isUuid(input.labId) || !isNotifyKind(input.kind)) return [];
  const recipients = resolveRecipients({
    kind: input.kind,
    labId: input.labId,
    profiles,
    prefs,
    actorUserId: input.actorUserId,
    includeActor: input.includeActor,
    userIds: input.recipients ?? null,
  });

  const dedupe = input.dedupeKey ? input.dedupeKey.slice(0, MAX_DEDUPE) : null;
  const rows: NotificationInsert[] = [];
  for (const recipient of recipients) {
    const content = contentFor(input, recipient);
    if (!content) continue;
    rows.push({
      lab_id: input.labId,
      user_id: recipient.userId,
      kind: input.kind,
      title: content.title,
      body: content.body,
      ref_id: isUuid(input.refId) ? input.refId : null,
      url: content.url,
      dedupe_key: dedupe,
      push_state: recipient.push ? "pending" : "skipped",
    });
  }
  return rows;
}

function contentFor(input: NotifyInput, recipient: Recipient): NotificationContent | null {
  const base = buildNotification(input.kind, input.params ?? {}, recipient.audience);
  if (!base) return null;
  const strip = recipient.audience === "technician" || input.kind === "doctor_order";
  const finish = (text: string, max: number) => clip(strip ? scrubSensitive(text) : text, max);
  return {
    ...base,
    title: input.title ? finish(input.title, MAX_TITLE) || base.title : base.title,
    body: input.body ? finish(input.body, MAX_BODY) : base.body,
    url: input.url ? safeInternalUrl(input.url, base.url) : base.url,
  };
}

// ===== الإرسال =====

export const MAX_ATTEMPTS = 3;
/** استنى قد إيه بعد المحاولة رقم 1 و2 (بالثواني) قبل ما نجرّب تاني */
export const RETRY_DELAYS_SECONDS = [60, 300] as const;
/** الإشعارات الخاصة بالاشتراك والحساب بتتبعت حتى لو المعمل موقوف أو الباقة منتهية */
export const ALWAYS_PUSH_KINDS: readonly string[] = ["plan_limit", "subscription_expiring", "lab_suspended"];
/** لو بقى فيه ميزة في الباقات بتفتح إشعارات الطاقم حطها هنا. دلوقتي مفيش (doctor_push للدكاترة بس)، فالطاقم مفتوح لكل الباقات. */
export const STAFF_PUSH_FEATURE: string | null = null;

export type NotificationRow = {
  id: string;
  lab_id: string;
  user_id: string | null;
  kind: string;
  title: string;
  body: string | null;
  ref_id: string | null;
  url: string | null;
  push_attempts: number;
  dedupe_key?: string | null;
};

export type RecipientRow = ProfileRow & { lab_id: string | null };
export type LabRow = { plan: unknown; plan_expires_at: unknown; suspended_at?: string | null };

export type FinishPatch =
  | { state: "sent" }
  | { state: "skipped"; reason: string }
  | { state: "failed"; error: string }
  | { state: "retry"; error: string; delaySeconds: number };

export type DispatchPorts = {
  /** FCM متظبط؟ لو لأ مش بنـclaim حاجة */
  configured(): boolean;
  claim(limit: number): Promise<NotificationRow[]>;
  recipient(userId: string): Promise<RecipientRow | null>;
  pushEnabled(userId: string, kind: string): Promise<boolean>;
  lab(labId: string): Promise<LabRow | null>;
  /** هل ميزة الباقة (STAFF_PUSH_FEATURE) مفتوحة للمعمل ده */
  hasFeature(lab: LabRow, feature: string): boolean;
  tokens(userId: string, labId: string): Promise<TokenTarget[]>;
  send(targets: TokenTarget[], payload: PushPayload): Promise<SendSummary>;
  finish(id: string, patch: FinishPatch): Promise<void>;
  /** طلب من الصفحة العامة: نسخة لكل فني شغال (idempotent بـ dedupe_key) */
  fanOut(row: NotificationRow): Promise<number>;
  now(): number;
};

export type RowOutcome = "sent" | "skipped" | "failed" | "retry";

export function backoffSeconds(attempts: number): number {
  return RETRY_DELAYS_SECONDS[Math.min(Math.max(attempts, 1), RETRY_DELAYS_SECONDS.length) - 1];
}

/** الصف بعد الـ claim: push_attempts بقى رقم المحاولة الحالية (1 = أول مرة) */
export async function processRow(row: NotificationRow, ports: DispatchPorts): Promise<RowOutcome> {
  const done = async (patch: FinishPatch): Promise<RowOutcome> => {
    await ports.finish(row.id, patch);
    return patch.state;
  };

  try {
    if (!row.user_id || !isNotifyKind(row.kind)) return await done({ state: "skipped", reason: "bad_row" });

    const user = await ports.recipient(row.user_id);
    if (!user || user.lab_id !== row.lab_id || !user.active || user.archived_at) {
      return await done({ state: "skipped", reason: "recipient_inactive" });
    }
    const audience = user.role === "owner" ? "owner" : user.role === "technician" ? "technician" : null;
    if (!audience) return await done({ state: "skipped", reason: "bad_role" });
    if (audience === "technician" && !isStaffKind(row.kind)) return await done({ state: "skipped", reason: "owner_only" });

    // طلب من الصفحة العامة وصل للمالك من الداتابيز: ننسخه للفنيين (الصف ده بيتبعت للمالك زي العادي).
    // لو ليه dedupe_key يبقى السيرفر اتعامل معاه (بعت للفنيين بنفسه، أو الطلب محتاج مراجعة المالك بس).
    if (row.kind === "doctor_order" && audience === "owner" && !row.dedupe_key) {
      try {
        await ports.fanOut(row);
      } catch (error) {
        console.error("[notify] fanOut", error instanceof Error ? error.message : error);
      }
    }

    if (!(await ports.pushEnabled(row.user_id, row.kind))) return await done({ state: "skipped", reason: "pref_off" });

    const lab = await ports.lab(row.lab_id);
    if (lab && !ALWAYS_PUSH_KINDS.includes(row.kind)) {
      if (lab.suspended_at) return await done({ state: "skipped", reason: "lab_suspended" });
      if (STAFF_PUSH_FEATURE && !ports.hasFeature(lab, STAFF_PUSH_FEATURE)) {
        return await done({ state: "skipped", reason: "plan_feature" });
      }
    }

    const targets = await ports.tokens(row.user_id, row.lab_id);
    if (targets.length === 0) return await done({ state: "skipped", reason: "no_tokens" });

    const payload = payloadOf(row, audience);
    let summary: SendSummary;
    try {
      summary = await ports.send(targets, payload);
    } catch (error) {
      return await failure(row, ports, `send: ${error instanceof Error ? error.message : String(error)}`);
    }

    if (summary.sent > 0) return await done({ state: "sent" });
    if (summary.failed === 0) return await done({ state: "skipped", reason: "tokens_invalid" });
    return await failure(row, ports, summary.lastMessage ?? "send failed");
  } catch (error) {
    try {
      return await failure(row, ports, `internal: ${error instanceof Error ? error.message : String(error)}`);
    } catch {
      return "failed";
    }
  }
}

async function failure(row: NotificationRow, ports: DispatchPorts, message: string): Promise<RowOutcome> {
  const error = message.slice(0, 200);
  if (row.push_attempts >= MAX_ATTEMPTS) {
    await ports.finish(row.id, { state: "failed", error });
    return "failed";
  }
  await ports.finish(row.id, { state: "retry", error, delaySeconds: backoffSeconds(row.push_attempts) });
  return "retry";
}

/** النص المخزّن في الصف بعد تنضيف تاني (لو للفني: من غير أرقام تليفون ولا أسعار) وبرابط داخلي بس */
export function payloadOf(row: NotificationRow, audience: "owner" | "technician"): PushPayload {
  const strip = audience === "technician" || row.kind === "doctor_order";
  const finish = (text: string, max: number) => clip(strip ? scrubSensitive(text) : text, max);
  const action = isNotifyKind(row.kind) ? (buildNotification(row.kind, {}, "owner")?.action ?? "افتح") : "افتح";
  return {
    title: finish(row.title, MAX_TITLE) || "إشعار من المعمل",
    body: finish(row.body ?? "", MAX_BODY),
    url: safeInternalUrl(row.url, "/today"),
    tag: clip(`${row.kind}-${row.ref_id ?? row.id}`, 80),
    action,
  };
}

export type DispatchSummary = {
  skipped?: string;
  claimed: number;
  sent: number;
  skippedRows: number;
  failed: number;
  retry: number;
};

export type DispatchOptions = { limit?: number; budgetMs?: number; maxRounds?: number };

/** بيجيب دفعات من الصفوف المعلّقة ويبعتها لحد ما يخلص أو الوقت يخلص. أي صف بيفشل ما بيوقفش الباقي. */
export async function runDispatch(ports: DispatchPorts, options: DispatchOptions = {}): Promise<DispatchSummary> {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
  const budgetMs = options.budgetMs ?? 40_000;
  const maxRounds = options.maxRounds ?? 5;
  const summary: DispatchSummary = { claimed: 0, sent: 0, skippedRows: 0, failed: 0, retry: 0 };

  if (!ports.configured()) return { ...summary, skipped: "push_not_configured" };

  const started = ports.now();
  for (let round = 0; round < maxRounds; round += 1) {
    if (ports.now() - started >= budgetMs) break;
    const rows = await ports.claim(limit);
    if (rows.length === 0) break;
    summary.claimed += rows.length;
    for (const row of rows) {
      const outcome = await processRow(row, ports);
      if (outcome === "sent") summary.sent += 1;
      else if (outcome === "skipped") summary.skippedRows += 1;
      else if (outcome === "retry") summary.retry += 1;
      else summary.failed += 1;
    }
    // مفيش break لو الدفعة ناقصة: ممكن الطلب العام يكون ولّد صفوف للفنيين ننتظرها في الجولة الجاية
  }
  return summary;
}

// تنفيذ الإشعارات المجدولة (تذكيرات). بيتنادى من /api/cron/lab-notifications.
// service role بس، ومبيرميش أبدًا: أي مرحلة بتفشل بتتسجّل في errors والباقي بيكمّل.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { cairoToday } from "@/lib/domain/dates";
import { receivableStatus } from "@/lib/domain/receivables";
import { loadDoctorBalances } from "@/lib/balances";
import { dispatchPending, notifyLab } from "@/lib/notify";
import { labHasFeature } from "@/lib/push";
import type { DispatchSummary, NotifyInput } from "@/lib/notify-core";
import {
  cairoHour,
  digestIsDue,
  dueSettingsOf,
  planDigest,
  planDues,
  planSubscriptionExpiring,
  planUnconfirmed,
  UNCONFIRMED_MAX_AGE_HOURS,
  type DueSettingsRow,
  type LabInfo,
  type OpenOrder,
  type OverdueCandidate,
  type StaffProfile,
} from "@/lib/notify-scheduled";

export type CronTask = "unconfirmed" | "digest" | "subscription" | "dues" | "cleanup";

const ALL_TASKS: readonly CronTask[] = ["unconfirmed", "digest", "subscription", "dues", "cleanup"];

/** frequent = اللي محتاج تكرار (كل 15 دقيقة)، daily = مرة في اليوم، all = الاتنين (الافتراضي لـ Vercel Cron اليومي) */
export function parseTasks(raw: string | null | undefined): CronTask[] {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "" || value === "all") return [...ALL_TASKS];
  if (value === "frequent") return ["unconfirmed", "digest"];
  if (value === "daily") return ["subscription", "dues", "cleanup"];
  const picked = value.split(",").map((t) => t.trim()) as CronTask[];
  return ALL_TASKS.filter((t) => picked.includes(t));
}

export type CronSummary = {
  ok: boolean;
  tasks: CronTask[];
  labs: number;
  created: Record<string, number>;
  dispatch?: DispatchSummary;
  cleanup?: unknown;
  truncated?: boolean;
  errors: string[];
};

const TIME_BUDGET_MS = 45_000;
const PAGE = 1000;
const MAX_ROWS = 10_000;

type DbError = { message: string } | null;

async function pageAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: DbError }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

async function loadLabs(admin: SupabaseClient): Promise<LabInfo[]> {
  // trial_ends_at من migration 056: بيفرّق تنبيه "التجربة قرّبت تخلص" عن "الاشتراك قرّب يخلص"
  const withTrial = await pageAll<LabInfo>((from, to) =>
    admin.from("labs").select("id, plan, plan_expires_at, suspended_at, trial_ends_at").order("id").range(from, to),
  ).catch(() => null);
  if (withTrial) return withTrial.filter((lab) => !lab.suspended_at);
  const withSuspended = await pageAll<LabInfo>((from, to) =>
    admin.from("labs").select("id, plan, plan_expires_at, suspended_at").order("id").range(from, to),
  ).catch(() => null);
  if (withSuspended) return withSuspended.filter((lab) => !lab.suspended_at);
  return pageAll<LabInfo>((from, to) => admin.from("labs").select("id, plan, plan_expires_at").order("id").range(from, to));
}

async function loadStaff(admin: SupabaseClient): Promise<StaffProfile[]> {
  const rows = await pageAll<StaffProfile & { active: boolean | null; archived_at: string | null }>((from, to) =>
    admin
      .from("profiles")
      .select("id, lab_id, role, active, archived_at")
      .not("lab_id", "is", null)
      .in("role", ["owner", "technician"])
      .order("id")
      .range(from, to),
  );
  return rows.filter((p) => p.active === true && !p.archived_at);
}

const ORDER_BASE = "id, lab_id, doctor_id, patient_name, due_date, status, source, confirmed_at, created_at, cancelled_at";

// assigned_to ممكن مايكونش موجود لو migration 047 لسه متطبقتش: نحاول بيه الأول وبعدين من غيره
async function loadOrders(admin: SupabaseClient, scope: "due" | "unconfirmed", today: string, now: Date): Promise<OpenOrder[]> {
  const run = (columns: string) =>
    pageAll<OpenOrder>((from, to) => {
      let query = admin.from("orders").select(columns).neq("status", "delivered").is("cancelled_at", null);
      if (scope === "due") {
        const horizon = new Date(Date.parse(`${today}T00:00:00Z`) + 3 * 86_400_000).toISOString().slice(0, 10);
        query = query.not("confirmed_at", "is", null).lte("due_date", horizon);
      } else {
        const since = new Date(now.getTime() - UNCONFIRMED_MAX_AGE_HOURS * 3_600_000).toISOString();
        query = query.eq("source", "doctor").is("confirmed_at", null).gte("created_at", since);
      }
      return query.order("id").range(from, to) as unknown as PromiseLike<{ data: OpenOrder[] | null; error: DbError }>;
    });
  try {
    return await run(`${ORDER_BASE}, assigned_to`);
  } catch {
    return run(ORDER_BASE);
  }
}

async function loadDoctorNames(admin: SupabaseClient, ids: readonly string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 100) {
    const { data } = await admin.from("doctors").select("id, name").in("id", unique.slice(i, i + 100));
    for (const row of (data ?? []) as { id: string; name: string | null }[]) if (row.name) names.set(row.id, row.name);
  }
  return names;
}

async function loadSettings(admin: SupabaseClient): Promise<Map<string, DueSettingsRow>> {
  const rows = await pageAll<DueSettingsRow>((from, to) =>
    admin
      .from("notification_settings")
      .select("lab_id, due_alert_enabled, due_alert_hour, due_alert_days, overdue_months, min_balance")
      .order("lab_id")
      .range(from, to),
  ).catch(() => [] as DueSettingsRow[]);
  return new Map(rows.map((row) => [row.lab_id, row]));
}

function groupBy<T>(items: readonly T[], key: (item: T) => string | null | undefined): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (!k) continue;
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

export async function runScheduledNotifications(options: { tasks?: readonly CronTask[]; now?: Date } = {}): Promise<CronSummary> {
  const now = options.now ?? new Date();
  const tasks = options.tasks ? [...options.tasks] : [...ALL_TASKS];
  const summary: CronSummary = { ok: true, tasks, labs: 0, created: {}, errors: [] };
  if (!hasAdminKey()) return { ...summary, ok: false, errors: ["no_admin_key"] };

  const admin = createAdminClient();
  const started = Date.now();
  const outOfTime = () => {
    const over = Date.now() - started > TIME_BUDGET_MS;
    if (over) summary.truncated = true;
    return over;
  };
  const fail = (task: string, error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[notify-cron] ${task}`, message);
    summary.errors.push(`${task}: ${message.slice(0, 160)}`);
  };
  const send = async (task: string, inputs: readonly NotifyInput[]) => {
    for (const input of inputs) {
      if (outOfTime()) break;
      const result = await notifyLab(input, { deliver: "none" });
      if (!result.ok) fail(task, result.error ?? result.skipped ?? "notify_failed");
      summary.created[task] = (summary.created[task] ?? 0) + result.inserted;
    }
  };

  const today = cairoToday(now);
  const hour = cairoHour(now);

  let labs: LabInfo[] = [];
  let staff: StaffProfile[] = [];
  try {
    [labs, staff] = await Promise.all([loadLabs(admin), loadStaff(admin)]);
  } catch (error) {
    fail("load", error);
    return { ...summary, ok: false };
  }
  summary.labs = labs.length;
  const activeLabIds = new Set(labs.map((lab) => lab.id));
  const staffByLab = groupBy(
    staff.filter((p) => activeLabIds.has(p.lab_id)),
    (p) => p.lab_id,
  );

  if (tasks.includes("subscription")) {
    try {
      await send("subscription", planSubscriptionExpiring(labs, today));
    } catch (error) {
      fail("subscription", error);
    }
  }

  if (tasks.includes("unconfirmed")) {
    try {
      const orders = (await loadOrders(admin, "unconfirmed", today, now)).filter((o) => activeLabIds.has(o.lab_id));
      const doctorNames = await loadDoctorNames(admin, orders.map((o) => o.doctor_id).filter((id): id is string => Boolean(id)));
      await send("unconfirmed", planUnconfirmed({ orders, doctorNames, now }));
    } catch (error) {
      fail("unconfirmed", error);
    }
  }

  if (tasks.includes("digest")) {
    try {
      const settings = await loadSettings(admin);
      // الملخص اليومي للباقة المدفوعة بس
      const dueLabIds = new Set(
        labs
          .filter((lab) => labHasFeature(lab.plan, lab.plan_expires_at, "daily_summary"))
          .filter((lab) => digestIsDue(dueSettingsOf(settings.get(lab.id)), hour))
          .map((lab) => lab.id),
      );
      if (dueLabIds.size > 0) {
        const orders = (await loadOrders(admin, "due", today, now)).filter((o) => dueLabIds.has(o.lab_id));
        const ordersByLab = groupBy(orders, (o) => o.lab_id);
        const sent = await pageAll<{ user_id: string }>((from, to) =>
          admin.from("lab_notifications").select("user_id").eq("kind", "due_digest").eq("dedupe_key", `due_digest:${today}`).order("user_id").range(from, to),
        ).catch(() => [] as { user_id: string }[]);
        const alreadySent = new Set(sent.map((row) => row.user_id));
        for (const labId of dueLabIds) {
          if (outOfTime()) break;
          const inputs = planDigest({
            labId,
            orders: ordersByLab.get(labId) ?? [],
            staff: staffByLab.get(labId) ?? [],
            settings: dueSettingsOf(settings.get(labId)),
            today,
            alreadySent,
          });
          await send("digest", inputs);
        }
      }
    } catch (error) {
      fail("digest", error);
    }
  }

  if (tasks.includes("dues")) {
    try {
      const settings = await loadSettings(admin);
      for (const lab of labs) {
        if (outOfTime()) break;
        if (!(staffByLab.get(lab.id) ?? []).some((p) => p.role === "owner")) continue;
        try {
          const balances = await loadDoctorBalances(admin, { labId: lab.id });
          const overdue = [...balances.entries()].filter(([, r]) => r.balance > 0 && receivableStatus(r) === "overdue");
          if (overdue.length === 0) continue;
          const names = await loadDoctorNames(admin, overdue.map(([id]) => id));
          const candidates: OverdueCandidate[] = overdue.map(([doctorId, r]) => ({
            doctorId,
            doctorName: names.get(doctorId) ?? "",
            balance: r.balance,
            monthsOverdue: r.monthsOverdue,
          }));
          const row = settings.get(lab.id);
          await send(
            "dues",
            planDues({
              labId: lab.id,
              candidates,
              overdueMonths: Number(row?.overdue_months) || 1,
              minBalance: Number(row?.min_balance) || 0,
              today,
            }),
          );
        } catch (error) {
          fail(`dues:${lab.id}`, error);
        }
      }
    } catch (error) {
      fail("dues", error);
    }
  }

  // إعادة محاولة أي push فشل أو لسه معلّق (ومنها اللي اتسجّل فوق)
  try {
    summary.dispatch = await dispatchPending();
  } catch (error) {
    fail("dispatch", error);
  }

  if (tasks.includes("cleanup")) {
    const { data, error } = await admin.rpc("lab_push_cleanup");
    if (error) fail("cleanup", error.message);
    else summary.cleanup = data;
  }

  summary.ok = summary.errors.length === 0;
  return summary;
}

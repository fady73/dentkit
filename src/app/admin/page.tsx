import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Banner, Card, Pill, buttonClass, tdClass, thClass, trClass } from "@/components/ui";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { cairoToday, formatDateAr } from "@/lib/domain/dates";
import { PLANS, effectivePlan, getLimit, normalizePlanKey, planName, type PlanKey } from "@/lib/plans";

export const metadata = { title: "المعامل | أدمن المنصة" };

type LabRow = {
  id: string;
  name: string;
  created_at: string;
  plan?: string;
  plan_expires_at?: string | null;
  plan_cancel_requested_at?: string | null;
  suspended_at?: string | null;
};

type StatsRow = {
  lab_id: string;
  orders_cycle: number;
  orders_total: number;
  active_users: number;
  last_order_at: string | null;
  last_sign_in_at: string | null;
};

type OwnerRow = { lab_id: string; full_name: string; email: string | null };

const DAY_MS = 86_400_000;
const ACTIVE_DAYS = 14;

function lastActivity(stats: StatsRow | undefined): string | null {
  const times = [stats?.last_order_at, stats?.last_sign_in_at].filter(Boolean) as string[];
  if (times.length === 0) return null;
  return times.reduce((a, b) => (Date.parse(a) > Date.parse(b) ? a : b));
}

const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { err } = await searchParams;
  const { db } = await requirePlatformAdmin();
  const today = cairoToday();
  const now = Date.now();

  let labsResult: { data: unknown; error: unknown } = await db
    .from("labs")
    .select("id, name, created_at, plan, plan_expires_at, plan_cancel_requested_at, suspended_at")
    .order("created_at", { ascending: false })
    .limit(500);
  // لو migration 035 لسه ما اتنفذتش عمود suspended_at مش موجود
  if (labsResult.error) {
    labsResult = await db
      .from("labs")
      .select("id, name, created_at, plan, plan_expires_at, plan_cancel_requested_at")
      .order("created_at", { ascending: false })
      .limit(500);
  }
  const labs = (labsResult.data ?? []) as LabRow[];

  const [{ data: ownerRows }, statsResult] = await Promise.all([
    db.from("profiles").select("lab_id, full_name, email").eq("role", "owner").eq("active", true),
    db.rpc("platform_lab_stats"),
  ]);
  const statsMissing = Boolean(statsResult.error);
  const stats = new Map<string, StatsRow>();
  for (const row of (statsResult.data ?? []) as StatsRow[]) stats.set(row.lab_id, row);
  const owners = new Map<string, OwnerRow>();
  for (const owner of (ownerRows ?? []) as OwnerRow[]) if (!owners.has(owner.lab_id)) owners.set(owner.lab_id, owner);

  const rows = labs.map((lab) => {
    const bookedPlan: PlanKey = normalizePlanKey(lab.plan) ?? "trial";
    const effective = effectivePlan(bookedPlan, lab.plan_expires_at ?? null, today);
    const stat = stats.get(lab.id);
    const activity = lastActivity(stat);
    const active = !lab.suspended_at && activity !== null && now - Date.parse(activity) <= ACTIVE_DAYS * DAY_MS;
    return { lab, bookedPlan, effective, stat, activity, active };
  });

  const perPlan = PLANS.filter((plan) => plan.key === "trial" || plan.key === "pro").map((plan) => ({
    plan,
    count: rows.filter((r) => r.effective.plan === plan.key).length,
  }));
  const summary = [
    { label: "كل المعامل", value: rows.length },
    { label: "معامل جديدة (آخر 30 يوم)", value: rows.filter((r) => now - Date.parse(r.lab.created_at) <= 30 * DAY_MS).length },
    { label: `نشطة (آخر ${ACTIVE_DAYS} يوم)`, value: rows.filter((r) => r.active).length },
    { label: "موقوفة", value: rows.filter((r) => r.lab.suspended_at).length },
    {
      label: "اشتراكات قربت تنتهي (7 أيام)",
      value: rows.filter((r) => !r.effective.expired && r.effective.daysLeft !== null && r.effective.daysLeft <= 7).length,
    },
    { label: "طلبات إلغاء التجديد", value: rows.filter((r) => r.lab.plan_cancel_requested_at).length },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-lg bg-h-e9edff text-brand">
          <ShieldCheck size={24} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">المعامل</h1>
          <p className="text-[13px] text-muted">إحصائيات وأرقام بس. بيانات المرضى والأسعار مش بتظهر هنا.</p>
        </div>
      </div>

      {err === "audit" ? <Banner tone="warn">ما قدرناش نسجّل العملية في سجل المراجعة، فمحصلش تغيير.</Banner> : null}
      {statsMissing ? (
        <Banner tone="warn">
          إحصائيات المعامل مش متاحة: شغّل migration 035 على قاعدة البيانات (دالة platform_lab_stats).
        </Banner>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {summary.map((item) => (
          <Card key={item.label} className="border-transparent p-5">
            <p className="text-[13px] text-muted">{item.label}</p>
            <p className="mt-1 text-3xl font-semibold">{item.value}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {perPlan.map(({ plan, count }) => (
          <Card key={plan.key} className="border-transparent p-5">
            <p className="text-[13px] text-muted">باقة {plan.name}</p>
            <p className="mt-1 text-3xl font-semibold">{count}</p>
          </Card>
        ))}
      </div>

      <Card className="overflow-x-auto border-transparent">
        <table className="table-cards w-full min-w-[980px] text-start">
          <thead>
            <tr>
              <th className={thClass}>المعمل</th>
              <th className={thClass}>الباقة</th>
              <th className={thClass}>طلبات الفترة</th>
              <th className={thClass}>تاريخ التسجيل</th>
              <th className={thClass}>آخر نشاط</th>
              <th className={thClass}>الحالة</th>
              <th className={thClass} />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ lab, bookedPlan, effective, stat, activity }) => {
              const owner = owners.get(lab.id);
              const limit = getLimit(effective, "orders_per_month");
              const planTone = bookedPlan === "trial" ? "gray" : effective.expired ? "red" : lab.plan_cancel_requested_at ? "amber" : "green";
              const planLabel = effective.expired
                ? `${planName(bookedPlan)} (منتهي)`
                : lab.plan_cancel_requested_at
                  ? `${planName(bookedPlan)} (إلغاء التجديد)`
                  : planName(bookedPlan);
              return (
                <tr key={lab.id} className={trClass}>
                  <td className="px-5 py-3 text-sm">
                    <p className="font-semibold">{lab.name}</p>
                    <p className="text-[12px] text-muted">{[owner?.full_name, owner?.email].filter(Boolean).join(" · ")}</p>
                  </td>
                  <td className={tdClass}>
                    <Pill tone={planTone}>{planLabel}</Pill>
                    {bookedPlan !== "trial" && lab.plan_expires_at ? (
                      <span className="mt-1 block text-[12px] text-muted">
                        لحد {formatDateAr(lab.plan_expires_at)}
                        {effective.daysLeft !== null && !effective.expired ? ` (باقي ${effective.daysLeft})` : ""}
                      </span>
                    ) : null}
                  </td>
                  <td className={tdClass}>
                    {stat ? stat.orders_cycle : "—"}
                    {stat && limit !== null ? ` من ${limit}` : ""}
                  </td>
                  <td className={tdClass}>{formatDateAr(dateOf(lab.created_at))}</td>
                  <td className={tdClass}>{activity ? formatDateAr(dateOf(activity)) : "—"}</td>
                  <td className={tdClass}>
                    {lab.suspended_at ? <Pill tone="red">موقوف</Pill> : <Pill tone="green">شغّال</Pill>}
                  </td>
                  <td className="px-5 py-3">
                    <Link href={`/admin/labs/${lab.id}`} className={buttonClass("secondary", "sm")}>
                      إدارة
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

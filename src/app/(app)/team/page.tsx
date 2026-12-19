import Link from "next/link";
import clsx from "clsx";
import { AlertTriangle, Inbox, Settings, UserRound } from "lucide-react";
import { Card, CardTitle, EmptyState, PageHeader, buttonClass, tdClass, thClass, trClass } from "@/components/ui";
import { requireOwner } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { countedOrders } from "@/lib/order-counts";
import { loadAssignees } from "@/lib/assignees";
import { cairoToday, monthBounds, monthKeyOf } from "@/lib/domain/dates";
import { buildWorkload, type WorkloadOrder } from "@/lib/team-workload";

export const metadata = { title: "شغل الفريق | DentKit" };

function Num({ value, tone }: { value: number; tone?: "danger" | "brand" | "ok" }) {
  return (
    <span
      className={clsx(
        "font-semibold tabular-nums",
        value === 0 ? "text-muted" : tone === "danger" ? "text-danger" : tone === "ok" ? "text-ok" : tone === "brand" ? "text-brand" : "text-ink",
      )}
    >
      {value}
    </span>
  );
}

export default async function TeamWorkloadPage() {
  await requireOwner();
  const supabase = await createClient();
  const today = cairoToday();
  const month = monthBounds(monthKeyOf(today));

  const [people, openResult, deliveredResult] = await Promise.all([
    loadAssignees(supabase),
    countedOrders(supabase.from("orders").select("assigned_to, status, due_date"))
      .neq("status", "delivered")
      .limit(5000),
    countedOrders(supabase.from("orders").select("assigned_to"))
      .eq("status", "delivered")
      .gte("delivered_on", month.start)
      .lt("delivered_on", month.end)
      .limit(5000),
  ]);

  // لو migration 047 لسه ما اتنفذتش، عمود assigned_to مش موجود
  const assignmentOff = Boolean(openResult.error);
  const { rows, unassigned } = buildWorkload({
    people,
    openOrders: (openResult.data ?? []) as WorkloadOrder[],
    deliveredAssignees: ((deliveredResult.data ?? []) as { assigned_to: string | null }[]).map((row) => row.assigned_to),
    today,
  });
  const technicians = rows.filter((row) => row.role === "technician");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="شغل الفريق"
        subtitle="كل فني عليه كام طلب، وإيه المتأخر، وإيه اللي محتاج يتوزّع."
        actions={
          <Link href="/settings?tab=team" className={buttonClass("secondary")}>
            <Settings size={16} />
            إدارة الفريق
          </Link>
        }
      />

      {assignmentOff ? (
        <Card>
          <EmptyState title="توزيع الشغل مش شغّال لسه." description="شغّل تحديث قاعدة البيانات 047 عشان تقدر تسند الطلبات للفنيين." />
        </Card>
      ) : (
        <>
          <Link
            href="/orders?assignee=none"
            className={clsx(
              "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-4 transition-colors",
              unassigned.open ? "border-h-fedf89 bg-h-fffaeb hover:bg-h-fffaeb/70" : "border-line bg-h-ffffff hover:bg-h-f9fafb",
            )}
          >
            <span className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-full bg-h-ffffff text-warn">
                <Inbox size={20} />
              </span>
              <span>
                <span className="block font-medium">طلبات مش متسندة لحد</span>
                <span className="text-[13px] text-muted">
                  {unassigned.open
                    ? `${unassigned.open} طلب مفتوح${unassigned.late ? `، منهم ${unassigned.late} متأخر` : ""}. افتح أي طلب واسنده لفني.`
                    : "كل الطلبات المفتوحة متسندة."}
                </span>
              </span>
            </span>
            <span className="text-2xl font-semibold tabular-nums">{unassigned.open}</span>
          </Link>

          <Card>
            <CardTitle>الفنيين</CardTitle>
            {technicians.length === 0 ? (
              <EmptyState
                icon={UserRound}
                title="مفيش فنيين لسه."
                description="ضيف فني أو ابعتله لينك دعوة، وبعدها اسند له الطلبات من صفحة الطلب."
                action={{ href: "/settings?tab=team", label: "إضافة فني" }}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="table-cards w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={thClass}>الاسم</th>
                      <th className={thClass}>مفتوح</th>
                      <th className={thClass}>متأخر</th>
                      <th className={thClass}>مطلوب النهارده</th>
                      <th className={thClass}>جاهز</th>
                      <th className={thClass}>اتسلم الشهر ده</th>
                      <th className={thClass} />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id ?? "none"} className={trClass}>
                        <td className={`${tdClass} font-medium`}>
                          {row.name}
                          {row.role === "owner" ? <span className="ms-2 text-[13px] text-muted">(صاحب المعمل)</span> : null}
                          {row.late > 0 ? <AlertTriangle size={14} className="ms-1.5 inline text-danger" aria-label="عليه متأخر" /> : null}
                        </td>
                        <td className={tdClass}>
                          <Num value={row.open} tone="brand" />
                        </td>
                        <td className={tdClass}>
                          <Num value={row.late} tone="danger" />
                        </td>
                        <td className={tdClass}>
                          <Num value={row.dueToday} />
                        </td>
                        <td className={tdClass}>
                          <Num value={row.ready} tone="ok" />
                        </td>
                        <td className={tdClass}>
                          <Num value={row.deliveredThisMonth} />
                        </td>
                        <td className={`${tdClass} text-end`}>
                          {row.id && row.open > 0 ? (
                            <Link href={`/orders?assignee=${row.id}`} className={buttonClass("ghost", "sm")}>
                              طلباته
                            </Link>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <p className="text-[13px] text-muted">
            «جاهز» مش محسوب في المتأخر لأن شغل الفني خلص. «اتسلم الشهر ده» بيتحسب لصاحب الطلب وقت التسليم.
          </p>
        </>
      )}
    </div>
  );
}

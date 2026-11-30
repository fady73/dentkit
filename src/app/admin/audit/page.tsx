import Link from "next/link";
import { ScrollText } from "lucide-react";
import { Banner, Card, tdClass, thClass, trClass } from "@/components/ui";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { AUDIT_LABELS } from "@/lib/audit";

export const metadata = { title: "سجل المراجعة | أدمن المنصة" };

type AuditRow = {
  id: string;
  actor_email: string | null;
  action: string;
  lab_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
};

// تفاصيل السجل بدون أي بيانات حساسة (الباسورد مبيتسجّلش أصلًا)
function summarize(details: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof details.label === "string") parts.push(details.label);
  if (typeof details.months === "number") parts.push(`${details.months} شهر`);
  if (typeof details.reason === "string") parts.push(`السبب: ${details.reason}`);
  if (typeof details.email === "string") parts.push(details.email);
  if (typeof details.ticket_id === "string") parts.push("تذكرة");
  return parts.join(" · ");
}

export default async function AuditPage() {
  const { db } = await requirePlatformAdmin();
  const { data, error } = await db
    .from("audit_log")
    .select("id, actor_email, action, lab_id, details, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as AuditRow[];

  const labIds = [...new Set(rows.map((row) => row.lab_id).filter(Boolean) as string[])];
  const { data: labs } = labIds.length ? await db.from("labs").select("id, name").in("id", labIds) : { data: [] };
  const labName = new Map((labs ?? []).map((lab) => [lab.id as string, lab.name as string]));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-lg bg-h-e9edff text-brand">
          <ScrollText size={24} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">سجل المراجعة</h1>
          <p className="text-[13px] text-muted">كل تغيير من الأدمن: مين وإمتى وإيه. آخر 200 عملية.</p>
        </div>
      </div>

      {error ? <Banner tone="warn">سجل المراجعة مش متاح: شغّل migration 035.</Banner> : null}

      <Card className="overflow-x-auto border-transparent">
        <table className="table-cards w-full min-w-[820px] text-start">
          <thead>
            <tr>
              <th className={thClass}>الوقت</th>
              <th className={thClass}>الأدمن</th>
              <th className={thClass}>العملية</th>
              <th className={thClass}>المعمل</th>
              <th className={thClass}>التفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={trClass}>
                <td className={tdClass}>{new Date(row.created_at).toLocaleString("ar-EG", { timeZone: "Africa/Cairo" })}</td>
                <td className={tdClass} dir="ltr">
                  {row.actor_email}
                </td>
                <td className={tdClass}>{AUDIT_LABELS[row.action] ?? row.action}</td>
                <td className={tdClass}>
                  {row.lab_id ? (
                    <Link href={`/admin/labs/${row.lab_id}`} className="text-brand hover:underline">
                      {labName.get(row.lab_id) ?? "معمل"}
                    </Link>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-5 py-3 text-[13px] text-muted">{summarize(row.details)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

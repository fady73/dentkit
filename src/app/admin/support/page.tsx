import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import { Card, Pill, tdClass, thClass, trClass } from "@/components/ui";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { formatSupportTime, supportStatus } from "@/lib/support";

export const metadata = { title: "تذاكر الدعم | الأدمن" };

type TicketRow = {
  id: string;
  subject: string;
  status: string;
  updated_at: string;
  labs: { name: string } | { name: string }[] | null;
};

export default async function AdminSupportPage() {
  const { db } = await requirePlatformAdmin();
  const { data } = await db
    .from("support_tickets")
    .select("id, subject, status, updated_at, labs(name)")
    .order("updated_at", { ascending: false })
    .limit(200);
  const tickets = (data ?? []) as TicketRow[];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-lg bg-h-e9edff text-brand">
          <LifeBuoy size={24} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">تذاكر الدعم</h1>
          <p className="text-[13px] text-muted">
            {tickets.filter((t) => t.status === "open").length} تذكرة مستنية ردّ
          </p>
        </div>
      </div>

      <Card className="overflow-x-auto border-transparent">
        <table className="table-cards w-full min-w-[720px] text-start">
          <thead>
            <tr>
              <th className={thClass}>الموضوع</th>
              <th className={thClass}>المعمل</th>
              <th className={thClass}>الحالة</th>
              <th className={thClass}>آخر تحديث</th>
            </tr>
          </thead>
          <tbody>
            {tickets.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-14 text-center text-sm text-muted">
                  مفيش تذاكر لسه
                </td>
              </tr>
            ) : null}
            {tickets.map((ticket) => {
              const lab = Array.isArray(ticket.labs) ? ticket.labs[0] : ticket.labs;
              const status = supportStatus(ticket.status);
              return (
                <tr key={ticket.id} className={trClass}>
                  <td className="px-5 py-3 text-sm">
                    <Link href={`/admin/support/${ticket.id}`} className="font-semibold text-brand hover:underline">
                      {ticket.subject}
                    </Link>
                  </td>
                  <td className={tdClass}>{lab?.name ?? "—"}</td>
                  <td className={tdClass}>
                    <Pill tone={status.tone}>{status.label}</Pill>
                  </td>
                  <td className={tdClass}>{formatSupportTime(ticket.updated_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

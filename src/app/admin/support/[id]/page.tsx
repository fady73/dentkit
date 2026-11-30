import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Card, Pill, buttonClass, textareaClass } from "@/components/ui";
import { SubmitForm } from "@/components/submit-form";
import { SupportThread, type SupportMessage } from "@/components/support-thread";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { SUPPORT_BODY_MAX, SUPPORT_UUID, formatSupportTime, supportStatus } from "@/lib/support";
import { replyAsSupport, setSupportStatus } from "../../actions";

export const metadata = { title: "تذكرة دعم | الأدمن" };

export default async function AdminSupportTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db: admin } = await requirePlatformAdmin();
  if (!SUPPORT_UUID.test(id)) notFound();

  const [{ data: ticket }, { data: messages }] = await Promise.all([
    admin.from("support_tickets").select("id, subject, status, created_at, labs(name)").eq("id", id).maybeSingle(),
    admin
      .from("support_messages")
      .select("id, author_role, author_name, body, created_at")
      .eq("ticket_id", id)
      .order("created_at", { ascending: true }),
  ]);
  if (!ticket) notFound();

  const lab = Array.isArray(ticket.labs) ? ticket.labs[0] : ticket.labs;
  const status = supportStatus(ticket.status);
  const closed = ticket.status === "closed";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin/support" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-brand">
          <ArrowRight size={16} className="rtl-flip" />
          كل التذاكر
        </Link>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{ticket.subject}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">
            <Pill tone={status.tone}>{status.label}</Pill>
            <span>{lab?.name ?? "—"}</span>
            <span>· اتفتحت {formatSupportTime(ticket.created_at)}</span>
          </p>
        </div>
        <form action={setSupportStatus}>
          <input type="hidden" name="ticket_id" value={ticket.id} />
          <input type="hidden" name="status" value={closed ? "open" : "closed"} />
          <button className={buttonClass("secondary")}>{closed ? "فتح من تاني" : "قفل التذكرة"}</button>
        </form>
      </div>

      <Card className="p-6">
        <SupportThread messages={(messages ?? []) as SupportMessage[]} viewer="admin" />
      </Card>

      <Card className="p-6">
        <h2 className="mb-4 text-base font-semibold">ردّ على صاحب المعمل</h2>
        <SubmitForm action={replyAsSupport} submitLabel="ابعت الرد" className="space-y-2">
          <input type="hidden" name="ticket_id" value={ticket.id} />
          <textarea
            name="body"
            required
            rows={4}
            dir="auto"
            maxLength={SUPPORT_BODY_MAX}
            placeholder="اكتب الرد هنا"
            className={textareaClass}
          />
        </SubmitForm>
      </Card>
    </div>
  );
}

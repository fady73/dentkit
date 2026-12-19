import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import { Card, EmptyState, Field, Pill, inputClass, textareaClass } from "@/components/ui";
import { SubmitForm } from "@/components/submit-form";
import { requireOwner } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SUPPORT_BODY_MAX, SUPPORT_SUBJECT_MAX, formatSupportTime, supportStatus } from "@/lib/support";
import { createTicket } from "./actions";

export const metadata = { title: "الدعم الفني | DentKit" };

type TicketRow = { id: string; subject: string; status: string; updated_at: string };

export default async function SupportPage() {
  await requireOwner({ allowLocked: true });
  const supabase = await createClient();
  const { data } = await supabase
    .from("support_tickets")
    .select("id, subject, status, updated_at")
    .order("updated_at", { ascending: false })
    .limit(100);
  const tickets = (data ?? []) as TicketRow[];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-lg bg-h-e9edff text-brand">
          <LifeBuoy size={24} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">الدعم الفني</h1>
          <p className="text-[13px] text-muted">اكتب مشكلتك أو سؤالك وفريق DentKit هيرد عليك هنا</p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        <Card className="p-6 xl:col-span-5">
          <h2 className="mb-4 text-base font-semibold">تذكرة جديدة</h2>
          <SubmitForm action={createTicket} submitLabel="ابعت التذكرة" className="space-y-4">
            <Field label="الموضوع">
              <input
                name="subject"
                required
                maxLength={SUPPORT_SUBJECT_MAX}
                placeholder="مثلا: مش قادر أطبع الفاتورة"
                className={inputClass}
              />
            </Field>
            <Field label="التفاصيل">
              <textarea
                name="body"
                required
                rows={6}
                dir="auto"
                maxLength={SUPPORT_BODY_MAX}
                placeholder="اشرحلنا المشكلة بالتفصيل، ولو فيه خطأ ظاهر اكتبه"
                className={textareaClass}
              />
            </Field>
          </SubmitForm>
        </Card>

        <Card className="xl:col-span-7">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-base font-semibold">تذاكرك</h2>
          </div>
          {tickets.length === 0 ? (
            <EmptyState title="مفيش تذاكر لسه" description="لو عندك مشكلة، اكتبها في الفورم وهنرد عليك." icon={LifeBuoy} />
          ) : (
            <ul className="divide-y divide-line">
              {tickets.map((ticket) => {
                const status = supportStatus(ticket.status);
                return (
                  <li key={ticket.id}>
                    <Link
                      href={`/support/${ticket.id}`}
                      className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-h-f9fafb"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{ticket.subject}</span>
                        <span className="text-[12px] text-muted">آخر تحديث {formatSupportTime(ticket.updated_at)}</span>
                      </span>
                      <Pill tone={status.tone}>{status.label}</Pill>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fail, text, type ActionState } from "@/lib/action-state";
import { requireOwner } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SUPPORT_BODY_MAX, SUPPORT_SUBJECT_MAX, SUPPORT_UUID } from "@/lib/support";

// فتح تذكرة جديدة: التذكرة + أول رسالة
export async function createTicket(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireOwner({ allowLocked: true });
  const subject = text(formData, "subject");
  const body = text(formData, "body");
  if (!subject) return fail("اكتب موضوع التذكرة");
  if (subject.length > SUPPORT_SUBJECT_MAX) return fail(`الموضوع طويل (${SUPPORT_SUBJECT_MAX} حرف كحد أقصى)`);
  if (!body) return fail("اكتب تفاصيل المشكلة");
  if (body.length > SUPPORT_BODY_MAX) return fail(`الرسالة طويلة (${SUPPORT_BODY_MAX} حرف كحد أقصى)`);

  const supabase = await createClient();
  const { data: ticket, error } = await supabase
    .from("support_tickets")
    .insert({ lab_id: ctx.lab.id, created_by: ctx.userId, subject })
    .select("id")
    .single();
  if (error || !ticket) {
    console.error("[support createTicket]", error?.message);
    return fail("ما قدرناش نفتح التذكرة. جرّب تاني.");
  }

  const { error: messageError } = await supabase.from("support_messages").insert({
    ticket_id: ticket.id,
    author_role: "owner",
    author_name: ctx.fullName,
    body,
  });
  if (messageError) {
    console.error("[support createTicket message]", messageError.message);
    await supabase.from("support_tickets").delete().eq("id", ticket.id);
    return fail("ما قدرناش نفتح التذكرة. جرّب تاني.");
  }

  revalidatePath("/support");
  redirect(`/support/${ticket.id}`);
}

// رد صاحب المعمل على تذكرة: بترجع "مستنية الرد" لو كانت مقفولة أو اتردّ عليها
export async function replyTicket(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireOwner({ allowLocked: true });
  const ticketId = text(formData, "ticket_id");
  const body = text(formData, "body");
  if (!SUPPORT_UUID.test(ticketId)) return fail("التذكرة مش موجودة");
  if (!body) return fail("اكتب الرد الأول");
  if (body.length > SUPPORT_BODY_MAX) return fail(`الرسالة طويلة (${SUPPORT_BODY_MAX} حرف كحد أقصى)`);

  const supabase = await createClient();
  const { error } = await supabase.from("support_messages").insert({
    ticket_id: ticketId,
    author_role: "owner",
    author_name: ctx.fullName,
    body,
  });
  if (error) {
    console.error("[support replyTicket]", error.message);
    return fail("ما قدرناش نبعت الرد. جرّب تاني.");
  }

  await supabase
    .from("support_tickets")
    .update({ status: "open", updated_at: new Date().toISOString() })
    .eq("id", ticketId);

  revalidatePath(`/support/${ticketId}`);
  revalidatePath("/support");
  return { ok: "اتبعت ردك" };
}

// صاحب المعمل يحذف تذكرته (والرسايل معاها)
export async function deleteTicket(formData: FormData): Promise<void> {
  const ctx = await requireOwner({ allowLocked: true });
  const ticketId = text(formData, "ticket_id");
  if (!SUPPORT_UUID.test(ticketId)) redirect("/support");

  const supabase = await createClient();
  const { error } = await supabase.from("support_tickets").delete().eq("id", ticketId).eq("lab_id", ctx.lab.id);
  if (error) console.error("[support deleteTicket]", error.message);

  revalidatePath("/support");
  redirect("/support");
}

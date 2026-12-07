"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { writeAudit, type AuditAction } from "@/lib/audit";
import { cairoToday } from "@/lib/domain/dates";
import { extendOneMonth, isPlanKey, planName } from "@/lib/plans";
import { fail, text, type ActionState } from "@/lib/action-state";
import { SUPPORT_BODY_MAX, SUPPORT_UUID, isSupportStatus } from "@/lib/support";
import { fireNotify } from "@/lib/notify-hooks";
import { labSuspendedNotify } from "@/lib/notify-events";

// كل action هنا بتبدأ بـ requirePlatformAdmin() بنفسها (مش بنعتمد على الـ layout)،
// وبتسجّل في audit_log قبل ما تغيّر أي حاجة: لو التسجيل فشل العملية بتتلغي.

const MONTHS = [1, 3, 6, 12];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REASON_MIN = 5;
const SUPPORT_REASON_MIN = 10;
const REASON_MAX = 300;

type Admin = Awaited<ReturnType<typeof requirePlatformAdmin>>;

async function audit(
  admin: Admin,
  action: AuditAction,
  labId: string | null,
  details: Record<string, unknown>,
  back: string,
): Promise<string> {
  try {
    return await writeAudit(admin.db, admin, action, labId, details);
  } catch {
    redirect(`${back}?err=audit`);
  }
}

// تفعيل أو تجديد باقة بعد ما العميل يدفع (الدفع برّه التطبيق): بيمدّد من تاريخ الانتهاء لو لسه شغّالة بنفس الباقة، وإلا من النهارده
export async function activatePlan(formData: FormData): Promise<void> {
  const admin = await requirePlatformAdmin();
  const labId = text(formData, "lab_id");
  const plan = text(formData, "plan");
  const months = Number(text(formData, "months"));
  // المنصة تعرض الآن باقتين فقط: مجانية واحترافي. أي قيمة قديمة (basic/enterprise)
  // سترفضها قاعدة البيانات بعد migration 052، لذلك لا نسمح بها حتى لو وصل الفورم يدويًا.
  if (!UUID.test(labId) || plan !== "pro" || !MONTHS.includes(months)) return;
  const back = `/admin/labs/${labId}`;

  const { data: lab } = await admin.db
    .from("labs")
    .select("plan, plan_expires_at, plan_started_at")
    .eq("id", labId)
    .maybeSingle();
  if (!lab) return;

  const today = cairoToday();
  const stillActive = lab.plan === plan && Boolean(lab.plan_expires_at) && lab.plan_expires_at >= today;
  let expires: string | null = stillActive ? lab.plan_expires_at : null;
  for (let i = 0; i < months; i += 1) expires = extendOneMonth(expires, today);

  await audit(
    admin,
    "plan_change",
    labId,
    {
      from: { plan: lab.plan, expires_at: lab.plan_expires_at },
      to: { plan, expires_at: expires },
      months,
      label: `${planName(isPlanKey(lab.plan) ? lab.plan : "trial")} → ${planName(plan)}`,
    },
    back,
  );

  await admin.db
    .from("labs")
    .update({
      plan,
      plan_expires_at: expires,
      plan_started_at: stillActive ? (lab.plan_started_at ?? today) : today,
      plan_cancel_requested_at: null,
    })
    .eq("id", labId);
  revalidatePath("/admin");
  revalidatePath(back);
}

// رجوع المعمل لباقة التجربة (مثلاً بعد طلب إلغاء)
export async function downgradeToTrial(formData: FormData): Promise<void> {
  const admin = await requirePlatformAdmin();
  const labId = text(formData, "lab_id");
  if (!UUID.test(labId)) return;
  const back = `/admin/labs/${labId}`;

  const { data: lab } = await admin.db.from("labs").select("plan, plan_expires_at").eq("id", labId).maybeSingle();
  if (!lab) return;

  await audit(
    admin,
    "plan_downgrade",
    labId,
    { from: { plan: lab.plan, expires_at: lab.plan_expires_at }, to: { plan: "trial", expires_at: null } },
    back,
  );

  await admin.db
    .from("labs")
    .update({ plan: "trial", plan_expires_at: null, plan_started_at: null, plan_cancel_requested_at: null })
    .eq("id", labId);
  revalidatePath("/admin");
  revalidatePath(back);
}

// إيقاف معمل (بسبب مكتوب). المعمل الموقوف ما يدخلش ولا يضيف طلبات ولينكات الدكاترة بتقف.
export async function suspendLab(formData: FormData): Promise<void> {
  const admin = await requirePlatformAdmin();
  const labId = text(formData, "lab_id");
  const reason = text(formData, "reason").slice(0, REASON_MAX);
  if (!UUID.test(labId)) return;
  const back = `/admin/labs/${labId}`;
  if (reason.length < REASON_MIN) redirect(`${back}?err=reason`);

  await audit(admin, "lab_suspend", labId, { reason }, back);
  const suspendedAt = new Date().toISOString();
  const { error } = await admin.db
    .from("labs")
    .update({ suspended_at: suspendedAt, suspended_reason: reason })
    .eq("id", labId);
  if (error) {
    console.error("[admin suspendLab]", error.message);
    redirect(`${back}?err=suspend`);
  }
  // المالك يعرف إن المعمل اتوقّف (بيتبعت حتى والمعمل موقوف). السبب مش بيتبعت في الإشعار.
  fireNotify(labSuspendedNotify({ labId, suspendedAt }));
  revalidatePath("/admin");
  revalidatePath(back);
}

export async function activateLab(formData: FormData): Promise<void> {
  const admin = await requirePlatformAdmin();
  const labId = text(formData, "lab_id");
  if (!UUID.test(labId)) return;
  const back = `/admin/labs/${labId}`;

  const { data: lab } = await admin.db.from("labs").select("suspended_reason").eq("id", labId).maybeSingle();
  await audit(admin, "lab_activate", labId, { previous_reason: lab?.suspended_reason ?? null }, back);
  await admin.db.from("labs").update({ suspended_at: null, suspended_reason: null }).eq("id", labId);
  revalidatePath("/admin");
  revalidatePath(back);
}

// تغيير كلمة مرور مستخدم (مثلاً صاحب معمل مش واصله إيميل الاستعادة). الباسورد نفسه مبيتسجّلش.
export async function setUserPassword(formData: FormData): Promise<void> {
  const admin = await requirePlatformAdmin();
  const userId = text(formData, "user_id");
  const password = String(formData.get("password") ?? "");
  if (!UUID.test(userId)) return;

  const { data: profile } = await admin.db.from("profiles").select("lab_id, email").eq("id", userId).maybeSingle();
  const back = profile?.lab_id ? `/admin/labs/${profile.lab_id}` : "/admin";
  if (password.length < 8) redirect(`${back}?pw=short`);

  await audit(admin, "password_reset", profile?.lab_id ?? null, { user_id: userId, email: profile?.email ?? null }, back);

  const { error } = await admin.db.auth.admin.updateUserById(userId, { password });
  if (error) {
    console.error("[admin setUserPassword]", error.message);
    redirect(`${back}?pw=err`);
  }
  redirect(`${back}?pw=ok`);
}

// نقل ملكية المعمل لفني من نفس المعمل. المعمل له مالك واحد، وده المكان الوحيد اللي بيتغيّر منه (مش من واجهة المعمل).
// لازم سبب، والعملية بتتسجّل قبل التنفيذ، والتبديل نفسه في transaction واحدة (platform_change_lab_owner).
export async function changeLabOwner(formData: FormData): Promise<void> {
  const admin = await requirePlatformAdmin();
  const labId = text(formData, "lab_id");
  const newOwnerId = text(formData, "new_owner_id");
  const reason = text(formData, "reason").slice(0, REASON_MAX);
  if (!UUID.test(labId) || !UUID.test(newOwnerId)) return;
  const back = `/admin/labs/${labId}`;
  if (reason.length < SUPPORT_REASON_MIN) redirect(`${back}?err=owner_reason`);

  const { data: members, error } = await admin.db
    .from("profiles")
    .select("id, email, role, active, archived_at")
    .eq("lab_id", labId);
  if (error || !members) redirect(`${back}?err=owner`);

  const target = members.find((member) => member.id === newOwnerId);
  if (!target || !target.active || target.archived_at || target.role !== "technician") redirect(`${back}?err=owner`);
  const previous = members.filter((member) => member.role === "owner").map((member) => ({ id: member.id, email: member.email }));

  await audit(
    admin,
    "lab_owner_change",
    labId,
    { reason, from: previous, to: { id: target.id, email: target.email } },
    back,
  );

  const { error: swapError } = await admin.db.rpc("platform_change_lab_owner", { p_lab: labId, p_new_owner: newOwnerId });
  if (swapError) {
    console.error("[admin changeLabOwner]", swapError.message);
    redirect(`${back}?err=owner`);
  }
  revalidatePath("/admin");
  revalidatePath(back);
  redirect(`${back}?owner=ok`);
}

// فتح معمل للدعم الفني: لازم سبب، وكل فتح بيتسجّل. صفحة الدعم نفسها بتتأكد من السجل ده قبل ما تعرض أي حاجة.
export async function openSupportView(formData: FormData): Promise<void> {
  const admin = await requirePlatformAdmin();
  const labId = text(formData, "lab_id");
  const reason = text(formData, "reason").slice(0, REASON_MAX);
  if (!UUID.test(labId)) return;
  const back = `/admin/labs/${labId}`;
  if (reason.length < SUPPORT_REASON_MIN) redirect(`${back}?err=support_reason`);

  const auditId = await audit(admin, "support_view_open", labId, { reason }, back);
  redirect(`${back}/support?a=${auditId}`);
}

// رد الأدمن على تذكرة دعم: بتبقى "اتردّ عليها"
export async function replyAsSupport(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin();
  const ticketId = text(formData, "ticket_id");
  const body = text(formData, "body");
  if (!SUPPORT_UUID.test(ticketId)) return fail("التذكرة مش موجودة");
  if (!body) return fail("اكتب الرد الأول");
  if (body.length > SUPPORT_BODY_MAX) return fail(`الرسالة طويلة (${SUPPORT_BODY_MAX} حرف كحد أقصى)`);

  const { data: ticket } = await admin.db.from("support_tickets").select("lab_id").eq("id", ticketId).maybeSingle();
  if (!ticket) return fail("التذكرة مش موجودة");

  try {
    await writeAudit(admin.db, admin, "support_reply", ticket.lab_id, { ticket_id: ticketId });
  } catch {
    return fail("ما قدرناش نسجّل العملية، فالرد ما اتبعتش. جرّب تاني.");
  }

  const { error } = await admin.db.from("support_messages").insert({
    ticket_id: ticketId,
    author_role: "admin",
    author_name: "فريق DentKit",
    body,
  });
  if (error) {
    console.error("[admin replyAsSupport]", error.message);
    return fail("ما قدرناش نبعت الرد. جرّب تاني.");
  }

  await admin.db
    .from("support_tickets")
    .update({ status: "answered", updated_at: new Date().toISOString() })
    .eq("id", ticketId);

  revalidatePath(`/admin/support/${ticketId}`);
  revalidatePath("/admin/support");
  return { ok: "اتبعت الرد" };
}

// قفل التذكرة أو فتحها من تاني
export async function setSupportStatus(formData: FormData): Promise<void> {
  const admin = await requirePlatformAdmin();
  const ticketId = text(formData, "ticket_id");
  const status = text(formData, "status");
  if (!SUPPORT_UUID.test(ticketId) || !isSupportStatus(status)) return;

  const { data: ticket } = await admin.db.from("support_tickets").select("lab_id, status").eq("id", ticketId).maybeSingle();
  if (!ticket) return;
  await audit(
    admin,
    "support_status",
    ticket.lab_id,
    { ticket_id: ticketId, from: ticket.status, to: status },
    `/admin/support/${ticketId}`,
  );

  await admin.db
    .from("support_tickets")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", ticketId);

  revalidatePath(`/admin/support/${ticketId}`);
  revalidatePath("/admin/support");
}

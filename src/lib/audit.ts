import type { SupabaseClient } from "@supabase/supabase-js";

export type AuditAction =
  | "plan_change"
  | "plan_downgrade"
  | "lab_suspend"
  | "lab_activate"
  | "password_reset"
  | "support_view_open"
  | "support_reply"
  | "support_status"
  | "team_create"
  | "team_password"
  | "team_suspend"
  | "team_activate"
  | "team_delete"
  | "team_archive"
  | "team_password_self"
  | "team_password_self_failed"
  | "lab_owner_change"
  | "payment_refund"
  | "lab_page_order"
  | "lab_page_request_dismiss"
  | "order_assign"
  | "team_perms"
  | "team_invite"
  | "team_invite_revoke"
  | "team_join";

/** userId = null: عملية أوتوماتيك من غير مستخدم (طلب من صفحة المعمل نزل أوردر لوحده) */
type Actor = { userId: string | null; email: string | null };

/**
 * بتكتب في audit_log بالـ service role (الجدول مقفول على أي حد تاني).
 * بنكتب السجل الأول: لو فشل الكتابة العملية بتتلغي، فمفيش تغيير من غير أثر.
 * بترجّع id السجل.
 */
export async function writeAudit(
  db: SupabaseClient,
  actor: Actor,
  action: AuditAction,
  labId: string | null,
  details: Record<string, unknown>,
): Promise<string> {
  const { data, error } = await db
    .from("audit_log")
    .insert({ actor_id: actor.userId, actor_email: actor.email, action, lab_id: labId, details })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[audit]", error?.message);
    throw new Error("audit_failed");
  }
  return data.id as string;
}

export const AUDIT_LABELS: Record<string, string> = {
  plan_change: "تغيير/تمديد باقة",
  plan_downgrade: "إنهاء الاشتراك وقفل الحساب",
  lab_suspend: "إيقاف معمل",
  lab_activate: "تفعيل معمل",
  password_reset: "تغيير كلمة مرور",
  support_view_open: "فتح معمل للدعم الفني",
  support_reply: "رد على تذكرة",
  support_status: "تغيير حالة تذكرة",
  team_create: "إضافة فني",
  team_password: "تغيير باسورد فني",
  team_suspend: "إيقاف فني",
  team_activate: "تفعيل فني",
  team_delete: "مسح فني",
  team_archive: "أرشفة فني (ليه سجلات)",
  team_password_self: "تغيير باسورد شخصي",
  team_password_self_failed: "محاولة فاشلة لتغيير الباسورد",
  lab_owner_change: "نقل ملكية معمل",
  payment_refund: "رد مبلغ لدكتور",
  lab_page_order: "طلب من صفحة المعمل نزل أوردر",
  lab_page_request_dismiss: "تجاهل طلب من صفحة المعمل",
  order_assign: "إسناد طلب لفني",
  team_perms: "تغيير صلاحيات فني",
  team_invite: "دعوة فني بلينك",
  team_invite_revoke: "إلغاء دعوة فني",
  team_join: "فني دخل من لينك الدعوة",
};

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireOwner, requireSession } from "@/lib/session";
import { fail, type ActionState } from "@/lib/action-state";
import { parseDueAlertForm, parsePrefsForm, targetUrl } from "@/lib/notification-view";

// كل الدوال هنا بتشتغل بجلسة المستخدم نفسه: الـ RLS بتحصر القراءة والتعديل على إشعاراته (user_id = auth.uid())
// وتعديل read_at بس. مفيش user_id بييجي من الفورم.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** فتح إشعار: بنعلّمه مقروء وبنروح لرابطه الداخلي */
export async function openNotification(id: string): Promise<void> {
  const ctx = await requireSession();
  let target = "/notifications";
  if (UUID.test(id)) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("lab_notifications")
      .select("url, read_at")
      .eq("id", id)
      .eq("user_id", ctx.userId)
      .maybeSingle();
    if (data) {
      target = targetUrl(data.url as string | null);
      if (!data.read_at) {
        await supabase
          .from("lab_notifications")
          .update({ read_at: new Date().toISOString() })
          .eq("id", id)
          .eq("user_id", ctx.userId)
          .is("read_at", null);
      }
    }
  }
  redirect(target);
}

export async function markAllNotificationsRead(): Promise<void> {
  const ctx = await requireSession();
  const supabase = await createClient();
  await supabase
    .from("lab_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", ctx.userId)
    .is("read_at", null);
  revalidatePath("/notifications");
}

/** تفضيلات المستخدم: push (موبايل/كمبيوتر) وداخل التطبيق لكل نوع مسموح لدوره */
export async function saveNotificationPrefs(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  const choices = parsePrefsForm((name) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : null;
  }, ctx.role);

  const supabase = await createClient();
  const now = new Date().toISOString();
  const { error } = await supabase.from("notification_prefs").upsert(
    choices.map((choice) => ({
      user_id: ctx.userId,
      kind: choice.kind,
      push: choice.push,
      in_app: choice.in_app,
      updated_at: now,
    })),
    { onConflict: "user_id,kind" },
  );
  if (error) {
    console.error("[notification_prefs]", error.message);
    return fail("ما قدرناش نحفظ الإعدادات. تأكد إن التحديثات الأخيرة على الداتابيز اتطبقت وجرّب تاني.");
  }
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: "اتحفظت إعدادات الإشعارات." };
}

/** تنبيه مواعيد التسليم اليومي (إعداد المعمل، للمالك بس) */
export async function saveDueAlertSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireOwner();
  const parsed = parseDueAlertForm(
    (name) => {
      const value = formData.get(name);
      return typeof value === "string" ? value : null;
    },
    (name) => formData.getAll(name).filter((value): value is string => typeof value === "string"),
  );
  if (!parsed.ok) return fail(parsed.error);

  const supabase = await createClient();
  const { error } = await supabase
    .from("notification_settings")
    .upsert({ lab_id: ctx.lab.id, ...parsed.value, updated_at: new Date().toISOString() }, { onConflict: "lab_id" });
  if (error) {
    console.error("[notification_settings]", error.message);
    return fail("ما قدرناش نحفظ إعدادات التنبيه. تأكد إن التحديثات الأخيرة على الداتابيز اتطبقت وجرّب تاني.");
  }
  revalidatePath("/notifications");
  return { ok: "اتحفظ تنبيه مواعيد التسليم." };
}

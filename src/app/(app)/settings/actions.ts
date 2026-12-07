"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { requireOwner, requireSession } from "@/lib/session";
import { fail, text, type ActionState } from "@/lib/action-state";
import { isEgyptianMobile, normalizeDigits } from "@/lib/domain/phone";
import { isUnitType, parsePriceInput } from "@/lib/domain/pricing";
import { featureBlockedMessage } from "@/lib/plan-access";
import { CLAIM_METHODS, CLAIM_METHOD_LABELS, type ClaimMethod } from "@/lib/domain/payment-claims";
import { writeAudit } from "@/lib/audit";
import { changeOwnPassword } from "@/lib/own-password";
import { fireNotify } from "@/lib/notify-hooks";
import { passwordChangedNotify } from "@/lib/notify-events";

export async function saveLab(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الإعدادات لصاحب المعمل بس.");
  const supabase = await createClient();

  const name = text(formData, "name");
  const governorate = text(formData, "governorate");
  const city = text(formData, "city") || "أسيوط";
  const address = text(formData, "address");
  const phone = normalizeDigits(text(formData, "phone"));

  if (name.length < 2) return fail("اكتب اسم المعمل.");
  if (phone && !isEgyptianMobile(phone)) return fail("رقم الموبايل 11 رقم ويبدأ بـ 01، أو يبدأ بـ +20.");

  const { error } = await supabase
    .from("labs")
    .update({ name, governorate: governorate || null, city, address: address || null, phone: phone || null })
    .eq("id", ctx.lab.id);
  if (error) {
    console.error("[saveLab]", error.message);
    return fail("ما قدرناش نحفظ البيانات. لو لسه ماشغّلتش migration 020 شغّله الأول.");
  }

  revalidatePath("/", "layout");
  return { ok: "اتحفظت بيانات المعمل." };
}

// طرق استقبال الدفع (lab_payment_methods): كل طريقة ليها سويتش تفعيل وبياناتها. تحصيل الدفع في الباقة المدفوعة بس.
// القفل بيحتفظ بالبيانات (is_active=false) عشان ترجع بضغطة. الدكتور بيشوف الطرق المفعّلة بس.
export async function savePaymentMethods(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الإعدادات لصاحب المعمل بس.");
  const blocked = await featureBlockedMessage(ctx.lab.id, "payment_collection");
  if (blocked) return fail(blocked);
  const supabase = await createClient();

  const rows: { lab_id: string; kind: ClaimMethod; handle: string; account_name: string | null; is_active: boolean }[] = [];
  for (const kind of CLAIM_METHODS) {
    const active = formData.get(`active_${kind}`) === "on";
    const rawHandle = text(formData, `handle_${kind}`);
    const handle = kind === "vodafone_cash" ? normalizeDigits(rawHandle) : rawHandle;
    const accountName = text(formData, `account_name_${kind}`).slice(0, 60);
    const name = CLAIM_METHOD_LABELS[kind];

    // طريقة مقفولة وفاضية: مفيش حاجة تتحفظ
    if (!handle && !active) continue;
    if (!handle) return fail(`اكتب بيانات ${name} أو اقفلها.`);
    if (handle.length < 3 || handle.length > 60) return fail(`بيانات ${name} لازم تكون بين 3 و60 حرف.`);
    rows.push({ lab_id: ctx.lab.id, kind, handle, account_name: accountName || null, is_active: active });
  }

  // الطريقة اللي اتمسحت بياناتها وهي مقفولة بتتشال
  const keep = rows.map((row) => row.kind);
  const { error: clearError } = await supabase
    .from("lab_payment_methods")
    .delete()
    .eq("lab_id", ctx.lab.id)
    .not("kind", "in", `(${keep.length ? keep.join(",") : "none"})`);
  if (clearError) return fail("ما قدرناش نحفظ طرق الدفع.");

  if (rows.length) {
    const { error } = await supabase.from("lab_payment_methods").upsert(rows, { onConflict: "lab_id,kind" });
    if (error) {
      console.error("[savePaymentMethods]", error.message);
      return fail("ما قدرناش نحفظ طرق الدفع. اتأكد إن migration 038 اتنفذ.");
    }
  }

  // التعليمات العامة للدكتور (labs.payment_instructions من 050). الخانة بتكون disabled لو 050 مش متطبقة فمبتتبعتش.
  if (formData.has("payment_instructions")) {
    const instructions = text(formData, "payment_instructions").slice(0, 500);
    const { error: instructionsError } = await supabase
      .from("labs")
      .update({ payment_instructions: instructions || null })
      .eq("id", ctx.lab.id);
    if (instructionsError) {
      console.error("[savePaymentMethods] instructions", instructionsError.message);
      return fail("اتحفظت طرق الدفع، بس التعليمات ما اتحفظتش. اتأكد إن تحديث قاعدة البيانات 050 اتنفذ.");
    }
  }

  revalidatePath("/settings");
  revalidatePath("/payments/transfers");
  return { ok: "اتحفظت طرق الدفع." };
}

// أنواع الشغل: الاسم وطريقة الحساب والسعر الافتراضي والظهور.
// تغيير أي حاجة هنا ما بيلمسش الطلبات المسجلة (كل طلب له نسخة من حسابه).
export async function saveWorkTypes(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الإعدادات لصاحب المعمل بس.");
  const supabase = await createClient();

  const { data: rows, error: readError } = await supabase.from("work_types").select("id, code");
  if (readError) return fail("ما قدرناش نقرا أنواع الشغل.");

  const visibleCount = (rows ?? []).filter((row) => formData.get(`active_${row.code}`) === "on").length;
  if (visibleCount === 0) return fail("لازم يفضل نوع شغل واحد ظاهر على الأقل.");

  for (const row of rows ?? []) {
    const name = text(formData, `name_${row.code}`).slice(0, 60);
    if (name.length < 2) return fail("اكتب اسم كل نوع شغل (حرفين على الأقل).");
    const unitType = text(formData, `unit_${row.code}`);
    if (!isUnitType(unitType)) return fail("طريقة الحساب مش صحيحة.");
    const parsed = parsePriceInput(text(formData, `price_${row.code}`));
    if (!parsed.ok) return fail(parsed.error);

    const { error } = await supabase
      .from("work_types")
      .update({
        name,
        unit_type: unitType,
        include_pontics: formData.get(`pontics_${row.code}`) === "on",
        is_active: formData.get(`active_${row.code}`) === "on",
      })
      .eq("id", row.id);
    if (error) return fail("ما قدرناش نحفظ أنواع الشغل.");

    const { error: priceError } = await supabase
      .from("work_type_pricing")
      .upsert(
        { work_type_id: row.id, lab_id: ctx.lab.id, default_price: parsed.value ?? 0 },
        { onConflict: "work_type_id" },
      );
    if (priceError) return fail("ما قدرناش نحفظ الأسعار.");
  }

  revalidatePath("/settings");
  revalidatePath("/orders/new");
  return { ok: "اتحفظت أنواع الشغل والأسعار. الطلبات المسجلة ما اتغيرتش." };
}

export async function addWorkType(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الإعدادات لصاحب المعمل بس.");

  const name = text(formData, "name").slice(0, 60);
  if (name.length < 2) return fail("اكتب اسم نوع الشغل.");
  const unitType = text(formData, "unit_type");
  if (!isUnitType(unitType)) return fail("اختار طريقة الحساب.");
  const parsed = parsePriceInput(text(formData, "price"));
  if (!parsed.ok) return fail(parsed.error);

  const supabase = await createClient();
  const { count } = await supabase
    .from("work_types")
    .select("id", { count: "exact", head: true })
    .eq("lab_id", ctx.lab.id);

  const { data: created, error } = await supabase
    .from("work_types")
    .insert({
      lab_id: ctx.lab.id,
      code: `custom_${randomUUID().slice(0, 8)}`,
      name,
      unit_type: unitType,
      include_pontics: formData.get("include_pontics") === "on",
      is_active: true,
      sort_order: (count ?? 0) + 1,
    })
    .select("id")
    .single();
  if (error || !created) return fail("ما قدرناش نضيف النوع ده. ممكن الاسم يكون متكرر.");

  const { error: priceError } = await supabase
    .from("work_type_pricing")
    .insert({ work_type_id: created.id, lab_id: ctx.lab.id, default_price: parsed.value ?? 0 });
  if (priceError) return fail("اتضاف النوع بس السعر ما اتحفظش. عدّل السعر من الجدول فوق.");

  revalidatePath("/settings");
  revalidatePath("/orders/new");
  return { ok: "اتضاف نوع الشغل." };
}

// أي مستخدم (مالك أو فني) يغيّر باسورده هو بس: لازم يكتب القديمة الأول.
// مفيش هنا user_id من الفورم: العملية دايمًا على حساب الجلسة الحالية.
export async function changeMyPassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  const supabase = await createClient();
  const admin = hasAdminKey() ? createAdminClient() : null;
  const actor = { userId: ctx.userId, email: ctx.email };

  const result = await changeOwnPassword(
    {
      async failedCount(sinceIso) {
        if (!admin) return 0;
        const { count } = await admin
          .from("audit_log")
          .select("id", { count: "exact", head: true })
          .eq("action", "team_password_self_failed")
          .eq("actor_id", ctx.userId)
          .gte("created_at", sinceIso);
        return count ?? 0;
      },
      async verifyCurrent(current) {
        const { error } = await supabase.auth.signInWithPassword({ email: ctx.email, password: current });
        return !error;
      },
      async audit(action, details) {
        if (!admin) return;
        await writeAudit(admin, actor, action, ctx.lab.id, details);
      },
      async updatePassword(password) {
        const { error } = await supabase.auth.updateUser({ password });
        if (!error) return { ok: true };
        console.error("[changeMyPassword]", error.status, error.code);
        const weak = error.code === "weak_password" || error.status === 422;
        return { ok: false, weak: weak ? error.message : undefined };
      },
    },
    {
      current: String(formData.get("current") ?? ""),
      password: String(formData.get("password") ?? ""),
      confirm: String(formData.get("confirm") ?? ""),
    },
  );

  if (!result.ok) return fail(result.error);
  // تنبيه أمان لأجهزة المستخدم نفسه (من غير أي محتوى للباسورد)
  fireNotify(passwordChangedNotify({ labId: ctx.lab.id, userId: ctx.userId, at: new Date() }));
  return { ok: "اتغيّرت كلمة المرور. الدخول الجاي بالباسورد الجديدة." };
}

const OVERDUE_MONTHS = [1, 2, 3];
const REPEAT_DAYS = [3, 7, 14, 30];

export async function saveNotificationSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الإعدادات لصاحب المعمل بس.");
  const blocked = await featureBlockedMessage(ctx.lab.id, "payment_reminders");
  if (blocked) return fail(blocked);
  const supabase = await createClient();

  const overdueMonths = Number(text(formData, "overdue_months"));
  const repeatDays = Number(text(formData, "repeat_days"));
  const minBalance = Number(normalizeDigits(text(formData, "min_balance")) || 0);
  if (!OVERDUE_MONTHS.includes(overdueMonths)) return fail("اختار بعد كام شهر يبدأ التذكير.");
  if (!REPEAT_DAYS.includes(repeatDays)) return fail("اختار التذكير يتكرر كل قد إيه.");
  if (!Number.isFinite(minBalance) || minBalance < 0) return fail("المبلغ لازم يكون رقم موجب.");

  const { error } = await supabase.from("notification_settings").upsert({
    lab_id: ctx.lab.id,
    payment_reminders: formData.get("payment_reminders") === "on",
    overdue_months: overdueMonths,
    repeat_days: repeatDays,
    min_balance: minBalance,
    updated_at: new Date().toISOString(),
  });
  if (error) return fail("ما قدرناش نحفظ الإعدادات. اتأكد إن migration 009 اتنفذ.");

  revalidatePath("/settings");
  return { ok: "اتحفظت إعدادات الإشعارات." };
}

export async function disconnectDrive(): Promise<void> {
  const ctx = await requireOwner();
  if (!hasAdminKey()) return;
  const admin = createAdminClient();
  await admin.from("lab_drive").delete().eq("lab_id", ctx.lab.id);
  revalidatePath("/settings");
}

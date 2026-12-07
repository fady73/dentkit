"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fail, safeNext, text, type ActionState } from "@/lib/action-state";
import { dropStaffToken } from "@/lib/push-tokens";
import { isEgyptianMobile, normalizeDigits } from "@/lib/domain/phone";

export type SignupState = {
  fieldErrors?: Record<string, string>;
  error?: string;
  ok?: string;
} | null;

async function siteUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function signIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = text(formData, "email");
  const password = String(formData.get("password") ?? "");
  const next = safeNext(text(formData, "next"));

  if (!email || !password) return fail("البريد أو كلمة المرور غير صحيحة.");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return fail("البريد أو كلمة المرور غير صحيحة.");

  redirect(next);
}

export async function signUp(_prev: SignupState, formData: FormData): Promise<SignupState> {
  const labName = text(formData, "lab_name");
  const fullName = text(formData, "full_name");
  const governorate = text(formData, "governorate");
  const city = text(formData, "city") || "أسيوط";
  const phone = normalizeDigits(text(formData, "phone"));
  const email = text(formData, "email");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const terms = formData.get("terms") === "on";
  const next = safeNext(text(formData, "next"));

  const fieldErrors: Record<string, string> = {};
  if (labName.length < 2) fieldErrors.lab_name = "اكتب اسم المعمل.";
  if (!fullName) fieldErrors.full_name = "اكتب اسمك.";
  if (!isEgyptianMobile(phone)) fieldErrors.phone = "رقم الموبايل 11 رقم ويبدأ بـ 01، أو يبدأ بـ +20.";
  if (!/^\S+@\S+\.\S+$/.test(email)) fieldErrors.email = "اكتب بريد صحيح.";
  if (password.length < 8) fieldErrors.password = "كلمة المرور 8 حروف على الأقل.";
  else if (password !== confirm) fieldErrors.confirm = "كلمتين المرور مش زي بعض.";
  if (!terms) fieldErrors.terms = "لازم توافق على الشروط.";
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  const supabase = await createClient();
  const base = await siteUrl();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { lab_name: labName, full_name: fullName, governorate, city, phone },
      emailRedirectTo: `${base}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });

  if (error) {
    console.error("[signUp]", error.status, error.code, error.message);
    if (!error.status) {
      // status 0 = ما وصلناش لـ Supabase أصلاً. نجرّب اتصال بسيط من غير أي مفتاح عشان نعرف السبب.
      try {
        const probe = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, { cache: "no-store" });
        console.error("[signUp] probe status", probe.status);
      } catch (probeError) {
        const cause = (probeError as { cause?: { code?: string; message?: string } }).cause;
        console.error("[signUp] probe failed", cause?.code, cause?.message);
      }
      return { error: "السيرفر مش قادر يوصل لقاعدة البيانات. شيّك على النت وجرّب تاني." };
    }
    if (/already|registered/i.test(error.message)) {
      return { fieldErrors: { email: "البريد ده مسجل قبل كده." } };
    }
    if (error.code === "email_address_invalid" || /invalid/i.test(error.message)) {
      return { fieldErrors: { email: "البريد ده مش مقبول. استخدم بريد حقيقي." } };
    }
    if (error.status === 429 || /rate limit/i.test(error.message)) {
      return { error: "محاولات كتير. استنى دقيقة وجرّب تاني." };
    }
    if (/database error/i.test(error.message)) {
      return { error: "قاعدة البيانات مش جاهزة. شغّل supabase/schema.sql على المشروع." };
    }
    return { error: "ما قدرناش ننشئ الحساب. جرّب تاني بعد شوية." };
  }

  // Supabase بيرجع مستخدم من غير هويات لما البريد مسجل ومفعّل تأكيد البريد
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return { fieldErrors: { email: "البريد ده مسجل قبل كده." } };
  }

  if (data.session) redirect(next);

  return { ok: `بعتنا رابط تأكيد على ${email}. افتحه عشان تدخل على معملك.` };
}

export async function requestReset(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = text(formData, "email");
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail("اكتب بريد صحيح.");

  const supabase = await createClient();
  const base = await siteUrl();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${base}/auth/callback?next=/reset`,
  });
  if (error) {
    console.error("[requestReset]", error.status, error.code, error.message);
    if (error.status === 429 || /rate limit/i.test(error.message)) {
      return fail("طلبات كتير في وقت قصير. استنى شوية وجرّب تاني.");
    }
    return fail("ما قدرناش نبعت الرابط دلوقتي. جرّب تاني بعد شوية.");
  }

  // نفس الرد سواء البريد موجود أو لا، عشان ما نكشفش مين مسجل
  return { ok: `بعتنا رابط على ${email}. افتحه واكتب كلمة مرور جديدة.` };
}

export async function updatePassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 8) return fail("كلمة المرور 8 حروف على الأقل.");
  if (password !== confirm) return fail("كلمتين المرور مش زي بعض.");

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    console.error("[updatePassword]", error.status, error.code, error.message);
    if (error.code === "same_password") return fail("الباسورد الجديدة لازم تكون غير القديمة.");
    if (error.code === "weak_password" || error.status === 422) {
      return fail(`كلمة المرور ضعيفة: ${error.message}`);
    }
    if (error.status === 401 || error.code === "session_not_found" || /session/i.test(error.message)) {
      return fail("الرابط انتهى أو اتفتح من متصفح تاني. اطلب رابط جديد.");
    }
    return fail(`ما قدرناش نغيّر كلمة المرور (${error.message}). جرّب تاني.`);
  }

  if (userData.user) {
    await supabase.from("profiles").update({ joined_at: new Date().toISOString() }).eq("id", userData.user.id).is("joined_at", null);
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", userData.user.id).maybeSingle();
    if (profile?.role === "technician") redirect("/orders");
  }
  redirect("/today");
}

// formData اختياري: لو الفورم بعتت push_token نمسح توكن إشعارات الجهاز ده قبل ما الجلسة تنتهي.
// أي مشكلة في المسح ما بتمنعش تسجيل الخروج.
export async function signOut(formData?: FormData) {
  const supabase = await createClient();
  const pushToken = formData ? text(formData, "push_token") : "";
  if (pushToken) {
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;
    if (userId) await dropStaffToken(userId, pushToken);
  }
  await supabase.auth.signOut();
  redirect("/login");
}

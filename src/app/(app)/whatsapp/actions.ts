"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/session";
import { fail, text, type ActionState } from "@/lib/action-state";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { deliverMessage, TEMPLATES, type TemplateKind } from "@/lib/whatsapp";
import { createTemplate, exchangeSignupCode, fetchPhoneInfo, isMetaAppConfigured, subscribeWaba } from "@/lib/meta";
import { encryptSecret } from "@/lib/crypto";

export async function saveWhatsappSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الواتساب لصاحب المعمل بس.");
  const supabase = await createClient();

  const { error } = await supabase.from("whatsapp_settings").upsert({
    lab_id: ctx.lab.id,
    on_order_created: formData.get("on_order_created") === "on",
    on_ready: formData.get("on_ready") === "on",
    on_month_end: formData.get("on_month_end") === "on",
  });
  if (error) return fail("مقدرناش نحفظ الإعدادات.");

  revalidatePath("/whatsapp");
  return { ok: "اتحفظت الإعدادات." };
}

export type ConnectInput = { code: string; wabaId: string; phoneNumberId: string };

// بيتنادي من الواجهة بعد ما المعمل يخلص نافذة Meta. بيبدل الكود بتوكن، ويخزن الحساب مشفر، ويسجل القوالب.
export async function connectWhatsapp(input: ConnectInput): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الربط لصاحب المعمل بس.");
  if (!isMetaAppConfigured()) {
    return fail("إعدادات Meta ناقصة في السيرفر (META_APP_ID / META_APP_SECRET / NEXT_PUBLIC_META_CONFIG_ID).");
  }
  if (!hasAdminKey()) return fail("SUPABASE_SERVICE_ROLE_KEY ناقص في السيرفر.");
  if (!input.code || !input.wabaId || !input.phoneNumberId) return fail("بيانات الربط ناقصة. جرّب تاني.");

  const exchanged = await exchangeSignupCode(input.code);
  if (!exchanged.ok) return fail(`Meta رفضت الربط: ${exchanged.error}`);
  const token = exchanged.data.access_token;

  const phone = await fetchPhoneInfo(input.phoneNumberId, token);
  if (!phone.ok) return fail(`مقدرناش نقرأ بيانات الرقم: ${phone.error}`);

  // مش شرط لنجاح الربط، بس مهم عشان الرسايل والإشعارات
  await subscribeWaba(input.wabaId, token);

  const admin = createAdminClient();
  const { error } = await admin.from("whatsapp_accounts").upsert({
    lab_id: ctx.lab.id,
    waba_id: input.wabaId,
    phone_number_id: input.phoneNumberId,
    display_phone: phone.data.display_phone_number ?? null,
    access_token_enc: encryptSecret(token),
    connected_at: new Date().toISOString(),
  });
  if (error) return fail("مقدرناش نحفظ بيانات الربط.");

  const problems: string[] = [];
  for (const kind of Object.keys(TEMPLATES) as TemplateKind[]) {
    const spec = TEMPLATES[kind];
    const result = await createTemplate(input.wabaId, token, spec);
    if (!result.ok && !/already exists|already/i.test(result.error)) {
      problems.push(`${spec.name}: ${result.error}`);
    }
  }

  revalidatePath("/whatsapp");
  if (problems.length) {
    return { ok: `اتربط الرقم، بس فيه قوالب ماتسجلتش: ${problems.join(" | ")}` };
  }
  return { ok: "اتربط الواتساب. القوالب اتبعتت لـ Meta للمراجعة، والإرسال الأوتوماتيك هيبدأ أول ما تتوافق." };
}

export async function disconnectWhatsapp(): Promise<ActionState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return fail("الفصل لصاحب المعمل بس.");
  if (!hasAdminKey()) return fail("SUPABASE_SERVICE_ROLE_KEY ناقص في السيرفر.");

  const admin = createAdminClient();
  const { error } = await admin.from("whatsapp_accounts").delete().eq("lab_id", ctx.lab.id);
  if (error) return fail("مقدرناش نفصل الرقم.");

  revalidatePath("/whatsapp");
  return { ok: "اتفصل الرقم. الرسايل اللي في الطابور هتستنى لحد ما تربط تاني." };
}

export async function retryMessage(formData: FormData) {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return;
  const id = text(formData, "message_id");
  const admin = createAdminClient();
  await admin.from("whatsapp_messages").update({ status: "queued", error: null }).eq("id", id).eq("lab_id", ctx.lab.id);
  await deliverMessage(id);
  revalidatePath("/whatsapp");
}

export async function markSent(formData: FormData) {
  const ctx = await requireSession();
  if (ctx.role !== "owner") return;
  const supabase = await createClient();
  await supabase
    .from("whatsapp_messages")
    .update({ status: "sent", sent_at: new Date().toISOString() })
    .eq("id", text(formData, "message_id"));
  revalidatePath("/whatsapp");
}

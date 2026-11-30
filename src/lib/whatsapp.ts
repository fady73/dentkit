import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { toWhatsAppNumber } from "@/lib/domain/phone";
import type { MessageKind } from "@/lib/domain/messages";
import { decryptSecret } from "@/lib/crypto";
import { graphBase, type TemplateSpec } from "@/lib/meta";

// ============ الإعدادات ============

export type WhatsAppSettings = {
  on_order_created: boolean;
  on_ready: boolean;
  on_month_end: boolean;
};

export async function getWhatsAppSettings(supabase: SupabaseClient): Promise<WhatsAppSettings> {
  const { data } = await supabase
    .from("whatsapp_settings")
    .select("on_order_created, on_ready, on_month_end")
    .maybeSingle();
  return data ?? { on_order_created: true, on_ready: true, on_month_end: false };
}

// ============ القوالب ============

export type TemplateKind = "order_received" | "order_ready" | "month_balance";

// ترتيب المتغيرات لازم يطابق {{1}} {{2}} ... في نص القالب
export const TEMPLATE_PARAMS: Record<TemplateKind, string[]> = {
  order_received: ["order_number", "procedure", "due_date", "lab_name"],
  order_ready: ["order_number", "lab_name"],
  month_balance: ["month", "amount", "lab_name"],
};

// القوالب دي بتتسجل تلقائياً في حساب كل معمل وقت الربط
export const TEMPLATES: Record<TemplateKind, TemplateSpec> = {
  order_received: {
    name: "maal_order_received",
    body: "تم استلام طلب {{1}} ({{2}}) من {{4}}. موعد التسليم: {{3}}. شكراً لثقتكم.",
    examples: ["A-1042", "تاج زيركون", "26/11/2026", "معمل النور"],
  },
  order_ready: {
    name: "maal_order_ready",
    body: "طلب {{1}} جاهز للاستلام من {{2}}. شكراً لثقتكم.",
    examples: ["A-1042", "معمل النور"],
  },
  month_balance: {
    name: "maal_month_balance",
    body: "الباقي على حسابكم لشهر {{1}}: {{2}}. يرجى التواصل مع {{3}} للسداد. شكراً لثقتكم.",
    examples: ["نوفمبر 2026", "7,400 ج.م", "معمل النور"],
  },
};

// ============ حساب الواتساب لكل معمل ============

export type WhatsAppAccount = { display_phone: string | null; connected_at: string };

export async function getWhatsAppAccount(labId: string): Promise<WhatsAppAccount | null> {
  if (!hasAdminKey()) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("whatsapp_accounts")
    .select("display_phone, connected_at")
    .eq("lab_id", labId)
    .maybeSingle();
  return (data as WhatsAppAccount | null) ?? null;
}

type LabCredentials = { phoneNumberId: string; token: string };

async function getLabCredentials(admin: ReturnType<typeof createAdminClient>, labId: string): Promise<LabCredentials | null> {
  const { data } = await admin
    .from("whatsapp_accounts")
    .select("phone_number_id, access_token_enc")
    .eq("lab_id", labId)
    .maybeSingle();
  if (!data) return null;
  return { phoneNumberId: data.phone_number_id, token: decryptSecret(data.access_token_enc) };
}

// ============ الإرسال ============

type SendResult = { ok: true; id: string } | { ok: false; error: string };

async function sendTemplate(
  creds: LabCredentials,
  input: { to: string; kind: TemplateKind; params: string[] },
): Promise<SendResult> {
  try {
    const response = await fetch(`${graphBase()}/${creds.phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toWhatsAppNumber(input.to),
        type: "template",
        template: {
          name: TEMPLATES[input.kind].name,
          language: { code: "ar" },
          components: [
            {
              type: "body",
              parameters: input.params.map((text) => ({ type: "text", text })),
            },
          ],
        },
      }),
      cache: "no-store",
      // من غير timeout، طلب واتساب معلّق كان بيوقف حفظ الطلب
      signal: AbortSignal.timeout(8000),
    });

    const json = (await response.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; error_user_msg?: string };
    };

    if (!response.ok) {
      return { ok: false, error: json.error?.error_user_msg || json.error?.message || `HTTP ${response.status}` };
    }
    const id = json.messages?.[0]?.id;
    return id ? { ok: true, id } : { ok: false, error: "Meta ماردتش برقم الرسالة" };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "خطأ في الاتصال" };
  }
}

// ============ الطابور ============

// بيضيف الرسالة للطابور. الإرسال بيحصل بعد كده في deliverMessage
export async function queueMessage(
  supabase: SupabaseClient,
  input: {
    labId: string;
    doctorId: string;
    orderId: string | null;
    kind: MessageKind;
    body: string;
    template: TemplateKind;
    params: string[];
  },
): Promise<string | null> {
  const { data, error } = await supabase
    .from("whatsapp_messages")
    .insert({
      lab_id: input.labId,
      doctor_id: input.doctorId,
      order_id: input.orderId,
      kind: input.kind,
      body: input.body,
      template_name: TEMPLATES[input.template].name,
      template_params: input.params,
      status: "queued",
    })
    .select("id")
    .single();
  if (error || !data) return null;
  return data.id;
}

export type DeliveryOutcome = "sent" | "failed" | "waiting";

// "waiting" معناها المعمل لسه مربطش الواتساب، فالرسالة بتفضل في الطابور لحد الربط
export async function deliverMessage(messageId: string): Promise<DeliveryOutcome> {
  if (!hasAdminKey()) return "waiting";

  const admin = createAdminClient();
  const { data: message } = await admin
    .from("whatsapp_messages")
    .select("id, lab_id, status, template_name, template_params, doctor:doctors(phone)")
    .eq("id", messageId)
    .maybeSingle();

  if (!message || message.status !== "queued") return "waiting";

  const creds = await getLabCredentials(admin, message.lab_id);
  if (!creds) return "waiting";

  const doctor = Array.isArray(message.doctor) ? message.doctor[0] : message.doctor;
  const kind = message.template_name ? templateKindOf(message.template_name) : null;
  if (!doctor?.phone || !kind) {
    await admin
      .from("whatsapp_messages")
      .update({ status: "failed", error: "الدكتور مفيش له رقم، أو القالب غلط" })
      .eq("id", messageId);
    return "failed";
  }

  const result = await sendTemplate(creds, { to: doctor.phone, kind, params: message.template_params ?? [] });

  if (result.ok) {
    await admin
      .from("whatsapp_messages")
      .update({ status: "sent", sent_at: new Date().toISOString(), error: null })
      .eq("id", messageId);
    return "sent";
  }

  await admin.from("whatsapp_messages").update({ status: "failed", error: result.error }).eq("id", messageId);
  return "failed";
}

function templateKindOf(name: string): TemplateKind | null {
  const entry = (Object.keys(TEMPLATES) as TemplateKind[]).find((kind) => TEMPLATES[kind].name === name);
  return entry ?? null;
}

// بيعالج الطابور كله: الرسايل اللي لسه ماتبعتتش
export async function processQueue(limit = 100): Promise<{ sent: number; failed: number; waiting: number }> {
  const summary = { sent: 0, failed: 0, waiting: 0 };
  if (!hasAdminKey()) return summary;

  const admin = createAdminClient();
  const { data } = await admin
    .from("whatsapp_messages")
    .select("id")
    .eq("status", "queued")
    .not("template_name", "is", null)
    .order("created_at")
    .limit(limit);

  for (const row of data ?? []) {
    const outcome = await deliverMessage(row.id);
    summary[outcome === "sent" ? "sent" : outcome === "failed" ? "failed" : "waiting"] += 1;
  }
  return summary;
}

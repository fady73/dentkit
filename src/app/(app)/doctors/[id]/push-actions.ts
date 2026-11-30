"use server";

import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/session";
import { fail, text, type ActionState } from "@/lib/action-state";
import { sendDoctorPush } from "@/lib/push";

// المعمل بيبعت رسالة حرة للدكتور على موبايله (لأي سبب)
export async function sendDoctorMessage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireSession();
  const supabase = await createClient();

  const doctorId = text(formData, "doctor_id");
  const message = text(formData, "message");
  if (!doctorId) return fail("الدكتور مش موجود.");
  if (!message) return fail("اكتب الرسالة.");
  if (message.length > 300) return fail("الرسالة أطول من 300 حرف.");

  const { data: doctor } = await supabase.from("doctors").select("id, portal_token").eq("id", doctorId).maybeSingle();
  if (!doctor?.portal_token) return fail("الدكتور ده مش عنده رابط حساب.");

  const outcome = await sendDoctorPush(
    supabase,
    { labId: ctx.lab.id, doctorId, kind: "manual" },
    {
      title: `${ctx.lab.name} · رسالة`,
      body: message,
      url: `/d/${doctor.portal_token}`,
      action: "افتح",
    },
  );

  if (outcome.result === "sent") return { ok: "اتبعتت للدكتور ✅" };
  if (outcome.result === "no_subscription") return fail("الدكتور مش مفعّل الإشعارات على أي جهاز.");
  return fail("مقدرناش نبعت الإشعار. شوف «آخر الإشعارات» تحت.");
}

import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { getMonthLedger } from "@/lib/accounts";
import { loadDoctorBalances } from "@/lib/balances";
import { amountDue } from "@/lib/domain/balance";
import { cairoToday, isLastDayOfMonth, monthKeyOf, monthLabel } from "@/lib/domain/dates";
import { formatEGP } from "@/lib/domain/billing";
import { monthBalanceMessage, withLabSignature } from "@/lib/domain/messages";
import { getAppUrl } from "@/lib/origin";
import { deliverMessage, queueMessage } from "@/lib/whatsapp";

// بيشتغل كل يوم، بس بيبعت فعلاً في آخر يوم في الشهر (بتوقيت القاهرة)
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!hasAdminKey()) {
    return Response.json({ skipped: "service role key missing" });
  }

  const today = cairoToday();
  if (!isLastDayOfMonth(today)) return Response.json({ skipped: "not last day", today });

  const admin = createAdminClient();
  const month = monthKeyOf(today);
  const label = monthLabel(month);
  const monthStart = `${month}-01T00:00:00+02:00`;

  const { data: settings } = await admin.from("whatsapp_settings").select("lab_id").eq("on_month_end", true);
  const results: { lab: string; queued: number; skipped: number }[] = [];

  for (const { lab_id } of settings ?? []) {
    const { data: lab } = await admin.from("labs").select("id, name").eq("id", lab_id).single();
    if (!lab) continue;

    const ledger = await getMonthLedger(admin, month, lab.id);
    const { data: doctors } = await admin.from("doctors").select("id, phone, portal_token").eq("lab_id", lab.id);
    const origin = await getAppUrl();

    // لا نكرر: لو الرسالة دي اتسجلت للدكتور ده في الشهر ده قبل كده، نتخطاه
    const { data: existing } = await admin
      .from("whatsapp_messages")
      .select("doctor_id")
      .eq("lab_id", lab.id)
      .eq("kind", "month_balance")
      .gte("created_at", monthStart);
    const alreadySent = new Set((existing ?? []).map((row) => row.doctor_id));

    let queued = 0;
    let skipped = 0;
    // الرصيد الكلي لكل دكتور: اللي خالص أو له رصيد ما بيجيلوش رسالة "الباقي"
    const balances = await loadDoctorBalances(admin, { labId: lab.id });
    for (const doctor of doctors ?? []) {
      const monthRemaining = ledger[doctor.id]?.remaining ?? 0;
      const remaining = amountDue(balances.get(doctor.id)?.balance ?? 0);
      if (monthRemaining <= 0 || remaining <= 0 || alreadySent.has(doctor.id)) {
        skipped += 1;
        continue;
      }
      const amount = formatEGP(remaining);
      const messageId = await queueMessage(admin, {
        labId: lab.id,
        doctorId: doctor.id,
        orderId: null,
        kind: "month_balance",
        body: withLabSignature(
          monthBalanceMessage({
            monthLabel: label,
            remaining,
            url: doctor.portal_token ? `${origin}/d/${doctor.portal_token}/account` : undefined,
          }),
          lab.name,
        ),
        template: "month_balance",
        params: [label, amount, lab.name],
      });
      if (messageId) {
        await deliverMessage(messageId);
        queued += 1;
      }
    }
    results.push({ lab: lab.name, queued, skipped });
  }

  return Response.json({ today, results });
}

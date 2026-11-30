import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { cairoToday, monthKeyOf, monthLabel } from "@/lib/domain/dates";
import { formatEGP } from "@/lib/domain/billing";
import { loadDoctorBalances } from "@/lib/balances";
import { computeReceivable, receivableStatus } from "@/lib/domain/receivables";
import { isPushConfigured, labHasFeature, sendDoctorPush } from "@/lib/push";
import { isLabSuspended } from "@/lib/lab-status";

const DAY_MS = 24 * 60 * 60 * 1000;

// بيشتغل كل يوم: بيبعت تذكير للدكاترة المتأخرين في الدفع حسب إعدادات كل معمل
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!hasAdminKey()) return Response.json({ skipped: "service role key missing" });
  if (!isPushConfigured()) return Response.json({ skipped: "push keys missing" });

  const admin = createAdminClient();
  const currentMonth = monthKeyOf(cairoToday());
  const now = Date.now();

  const { data: settings } = await admin
    .from("notification_settings")
    .select("lab_id, overdue_months, repeat_days, min_balance")
    .eq("payment_reminders", true);

  const results: { lab: string; sent: number; skipped: number }[] = [];

  for (const setting of settings ?? []) {
    const { data: lab } = await admin
      .from("labs")
      .select("id, name, plan, plan_expires_at")
      .eq("id", setting.lab_id)
      .single();
    if (!lab) continue;
    // تذكيرات الدفع على الموبايل من باقة أساسي وفوق بس
    if (!labHasFeature(lab.plan, lab.plan_expires_at, "payment_reminders")) continue;
    if (await isLabSuspended(admin, lab.id)) continue;

    const { data: doctors } = await admin
      .from("doctors")
      .select("id, portal_token, last_payment_reminder_at, doctor_push_subscriptions!inner(id)")
      .eq("lab_id", lab.id);

    const balances = await loadDoctorBalances(admin, { labId: lab.id });
    let sent = 0;
    let skipped = 0;
    for (const doctor of doctors ?? []) {
      const lastAt = doctor.last_payment_reminder_at ? new Date(doctor.last_payment_reminder_at).getTime() : 0;
      if (now - lastAt < setting.repeat_days * DAY_MS || !doctor.portal_token) {
        skipped += 1;
        continue;
      }

      const receivable = balances.get(doctor.id) ?? computeReceivable({ orders: [], payments: [], currentMonth });

      // الدكتور الخالص أو اللي له رصيد (balance <= 0) مش بيتبعتله تذكير أبدًا
      const due =
        receivable.balance > 0 &&
        receivableStatus(receivable) === "overdue" &&
        receivable.monthsOverdue >= setting.overdue_months &&
        receivable.balance >= Number(setting.min_balance ?? 0);
      if (!due || !receivable.oldestUnpaidMonth) {
        skipped += 1;
        continue;
      }

      const result = await sendDoctorPush(admin, { labId: lab.id, doctorId: doctor.id }, {
        title: `${lab.name} · تذكير بالحساب`,
        body: `عليك ${formatEGP(receivable.balance)} متأخرة من ${monthLabel(receivable.oldestUnpaidMonth)}. اضغط لعرض كشف الحساب.`,
        url: `/d/${doctor.portal_token}`,
        tag: `payment-${doctor.id}`,
        action: "كشف الحساب",
      });

      if (result.sent > 0) {
        await admin
          .from("doctors")
          .update({ last_payment_reminder_at: new Date().toISOString() })
          .eq("id", doctor.id);
        sent += 1;
      } else {
        skipped += 1;
      }
    }
    results.push({ lab: lab.name, sent, skipped });
  }

  return Response.json({ month: currentMonth, results });
}

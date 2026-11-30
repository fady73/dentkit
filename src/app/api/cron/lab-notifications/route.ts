import { checkDispatchAuth } from "@/lib/notify-auth";
import { parseTasks, runScheduledNotifications } from "@/lib/notify-cron";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// التذكيرات المجدولة: تأكيد الطلبات، ملخص التسليم، المستحقات المتأخرة، نهاية الاشتراك + إعادة إرسال الـ push.
// محمي بـ x-notify-secret (NOTIFY_DISPATCH_SECRET) أو Bearer CRON_SECRET (Vercel Cron).
// ?tasks=frequent (كل 15 دقيقة) | daily (مرة يوميًا) | all (الافتراضي) | أو قائمة: unconfirmed,digest,subscription,dues,cleanup
async function handle(request: Request) {
  const auth = checkDispatchAuth(request);
  if (auth === "missing") return Response.json({ error: "unauthorized" }, { status: 401 });
  if (auth === "denied") return Response.json({ error: "forbidden" }, { status: 403 });

  const tasks = parseTasks(new URL(request.url).searchParams.get("tasks"));
  const summary = await runScheduledNotifications({ tasks });
  return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;

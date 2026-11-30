import { checkDispatchAuth } from "@/lib/notify-auth";
import { dispatchPending } from "@/lib/notify";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// بيبعت الإشعارات المعلّقة (push). محمي بـ x-notify-secret (NOTIFY_DISPATCH_SECRET) أو Bearer CRON_SECRET.
// GET عشان Vercel Cron، و POST للاستدعاء اليدوي. مفيش جلسة مستخدم هنا (proxy.ts بيسيب /api يعدي).
async function handle(request: Request) {
  const auth = checkDispatchAuth(request);
  if (auth === "missing") return Response.json({ error: "unauthorized" }, { status: 401 });
  if (auth === "denied") return Response.json({ error: "forbidden" }, { status: 403 });

  const raw = Number(new URL(request.url).searchParams.get("limit"));
  const limit = Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), 100) : undefined;
  const summary = await dispatchPending({ limit });
  return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;

import { processQueue } from "@/lib/whatsapp";
import { isAuthorizedCron } from "@/lib/cron-auth";

// Vercel Cron بيكلّمه كل ساعة. بيبعت الرسايل اللي في الطابور
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const summary = await processQueue();
  return Response.json(summary);
}

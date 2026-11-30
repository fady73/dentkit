import { NextResponse } from "next/server";
import { getSessionState } from "@/lib/session";
import { registerStaffToken, validToken } from "@/lib/push-tokens";

const PLATFORMS = ["web", "android", "ios"] as const;

// تسجيل جهاز الموظف في الخلفية. route handler مش server action عشان طلب بطيء هنا ما يأخرش التنقل بين الصفحات
// (الـ server actions بتتنفذ ورا بعض في نفس الصفحة). المستخدم دايمًا صاحب الجلسة.
export async function POST(request: Request) {
  const session = await getSessionState();
  if (session.state !== "ready") return NextResponse.json({ ok: false, error: "سجّل دخولك الأول." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { token?: unknown; platform?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  if (!validToken(token)) return NextResponse.json({ ok: false, error: "توكن الجهاز مش صالح." }, { status: 400 });
  const platform = (PLATFORMS as readonly string[]).includes(String(body?.platform))
    ? (body?.platform as (typeof PLATFORMS)[number])
    : "web";

  const result = await registerStaffToken(session.ctx.userId, token, platform, request.headers.get("user-agent"));
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}

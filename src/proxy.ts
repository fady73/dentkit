import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { checkPlatformAdmin } from "@/lib/platform-admin-check";

// /api بيحمي نفسه بـ CRON_SECRET، ومش محتاج جلسة مستخدم
// /track صفحة تتبع الطلب للدكتور (بتوكن سري في الرابط)، و/track/r متابعة طلب صفحة المعمل قبل وبعد القبول
// /privacy و/terms و/data-deletion مطلوبين من Meta، ولازم يبقوا عامين
// /icon و/app-icon أيقونة التطبيق
// "/" الصفحة الرئيسية العامة (الباقات). اللي مسجّل دخوله بيتحوّل لـ /today تحت.
const PUBLIC_PATHS = [
  "/",
  "/login",
  "/signup",
  "/forgot",
  "/reset",
  "/auth",
  "/api",
  "/track",
  "/portal",
  "/send",
  "/d",
  "/l",
  // لينك دعوة الفني: الفني لسه معندوش حساب
  "/join",
  "/sitemap.xml",
  "/robots.txt",
  "/privacy",
  "/terms",
  "/data-deletion",
  "/icon",
  "/app-icon",
  "/firebase-messaging-sw.js",
  "/badge",
  "/apple-icon",
  "/manifest.webmanifest",
  // صفحة "مفيش نت" بتاعة التطبيق (الـ service worker بيخزنها)
  "/offline",
];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

const LEGACY_HOSTS = new Set(["maal-gamma.vercel.app"]);

export async function proxy(request: NextRequest) {
  const host = request.headers.get("host")?.split(":")[0]?.toLowerCase();
  if (host && LEGACY_HOSTS.has(host)) {
    const dest = new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, "https://dentkit.app");
    return NextResponse.redirect(dest, 301);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(list) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // التجديد بيحصل هنا. getClaims بيتحقق من توقيع الـ JWT محلياً (من غير رحلة شبكة
  // لـ Supabase في كل طلب) وبيجدد الجلسة لما تنتهي.
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims ?? null;

  const { pathname, search } = request.nextUrl;

  const redirectTo = (url: URL) => {
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  };

  // لوحة أدمن المنصة: أي حد مش في platform_admins (حتى غير المسجّل) بياخد 404 عادي،
  // قبل أي redirect لصفحة الدخول عشان محدش يعرف إن /admin موجودة.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    const email = typeof user?.email === "string" ? user.email : null;
    const allowed = user ? await checkPlatformAdmin(supabase, email) : false;
    if (!allowed) {
      const notFound = NextResponse.rewrite(new URL("/admin-not-found", request.url));
      response.cookies.getAll().forEach((c) => notFound.cookies.set(c));
      return notFound;
    }
  }

  if (!user && !isPublic(pathname)) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return redirectTo(url);
  }

  // رابط الاستعادة اللي جاي على "/" بـ code لازم يوصل للصفحة نفسها حتى لو فيه جلسة
  const isRecoveryLanding = pathname === "/" && (request.nextUrl.searchParams.has("code") || request.nextUrl.searchParams.has("token_hash"));
  if (user && !isRecoveryLanding && (pathname === "/login" || pathname === "/signup" || pathname === "/")) {
    return redirectTo(new URL("/today", request.url));
  }

  if (pathname === "/d" || pathname.startsWith("/d/") || pathname.startsWith("/track/r/") || pathname.startsWith("/join/")) {
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};

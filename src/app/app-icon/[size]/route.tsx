import { ImageResponse } from "next/og";
import { AppIconArt } from "@/components/app-icon-art";
import { PWA_ICON_SIZES } from "@/lib/app-icons";

// أيقونات التطبيق بمقاسات المانيفست (/app-icon/192 و /app-icon/512). الخلفية مالية المربع والسن في النص،
// فنفس الصورة تنفع "maskable" (أندرويد بيقصها دايرة أو مربع بحواف).
export function generateStaticParams() {
  return PWA_ICON_SIZES.map((size) => ({ size: String(size) }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Number((await params).size);
  if (!(PWA_ICON_SIZES as readonly number[]).includes(size)) return new Response("Not found", { status: 404 });
  return new ImageResponse(<AppIconArt size={size} />, {
    width: size,
    height: size,
    headers: { "Cache-Control": "public, max-age=86400" },
  });
}

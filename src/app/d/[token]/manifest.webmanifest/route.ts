import { NextResponse } from "next/server";
import { MANIFEST_ICONS } from "@/lib/app-icons";

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  return NextResponse.json(
    {
      name: "DentKit",
      short_name: "DentKit",
      start_url: `/d/${token}`,
      display: "standalone",
      dir: "rtl",
      lang: "ar",
      background_color: "#f6f7f9",
      theme_color: "#0f6e6b",
      icons: MANIFEST_ICONS,
    },
    { headers: { "Content-Type": "application/manifest+json", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } },
  );
}

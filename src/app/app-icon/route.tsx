import { ImageResponse } from "next/og";
import { AppIconArt } from "@/components/app-icon-art";

// 1024x1024 PNG لرفعها في Meta (App icon). افتح /app-icon واحفظ الصورة.
export async function GET() {
  return new ImageResponse(<AppIconArt size={1024} />, { width: 1024, height: 1024 });
}

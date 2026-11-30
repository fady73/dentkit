import { NextResponse } from "next/server";
import { requireSession } from "@/lib/session";
import { driveAuthUrl, driveOAuthOrigin, googleDriveConfigured, signDriveState } from "@/lib/drive";

export async function GET(request: Request) {
  const origin = driveOAuthOrigin(request);
  const back = new URL("/settings?tab=drive", origin || "https://dentkit.app");
  const ctx = await requireSession();
  if (ctx.role !== "owner") {
    back.searchParams.set("drive", "error");
    back.searchParams.set("reason", "owner");
    return NextResponse.redirect(back);
  }
  if (!googleDriveConfigured()) {
    back.searchParams.set("drive", "error");
    back.searchParams.set("reason", "config");
    return NextResponse.redirect(back);
  }
  return NextResponse.redirect(driveAuthUrl(origin, signDriveState(ctx.lab.id)));
}

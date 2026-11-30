import { NextResponse } from "next/server";
import { requireSession } from "@/lib/session";
import { driveOAuthOrigin, exchangeDriveCode, readDriveState, saveDriveConnection } from "@/lib/drive";

export async function GET(request: Request) {
  const origin = driveOAuthOrigin(request);
  const back = new URL("/settings?tab=drive", origin || "https://dentkit.app");
  const url = new URL(request.url);
  const fail = (reason: string) => {
    back.searchParams.set("drive", "error");
    back.searchParams.set("reason", reason);
    return NextResponse.redirect(back);
  };

  if (url.searchParams.get("error")) return fail("denied");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return fail("denied");

  const labId = readDriveState(state);
  const ctx = await requireSession();
  if (!labId || labId !== ctx.lab.id || ctx.role !== "owner") return fail("denied");

  try {
    const connected = await exchangeDriveCode(origin, code);
    await saveDriveConnection(ctx.lab.id, connected);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return fail(message === "token" ? "token" : message === "folder" ? "folder" : "save");
  }

  back.searchParams.set("drive", "connected");
  return NextResponse.redirect(back);
}

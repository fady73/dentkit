import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/session";
import { downloadDriveFile, driveFileId } from "@/lib/drive";

export async function GET(_request: Request, context: { params: Promise<{ fileId: string }> }) {
  const ctx = await requireSession();
  const { fileId } = await context.params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("order_files")
    .select("id, path, name, lab_id")
    .eq("id", fileId)
    .maybeSingle();

  const row = data as { path: string; name: string; lab_id: string } | null;
  const googleId = row && row.lab_id === ctx.lab.id ? driveFileId(row.path) : null;
  if (!row || !googleId) return new NextResponse("الملف مش موجود", { status: 404 });

  const file = await downloadDriveFile(ctx.lab.id, googleId);
  if (!file) return new NextResponse("اربط جوجل درايف من الإعدادات عشان الملف يتحمّل", { status: 409 });

  const extension = row.name.split(".").pop()?.toLowerCase() ?? "";
  const mime: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    bmp: "image/bmp",
    pdf: "application/pdf",
  };
  const inline = extension in mime;
  const encoded = encodeURIComponent(row.name);
  return new NextResponse(file.body, {
    headers: {
      "Content-Type": mime[extension] || file.headers.get("Content-Type") || "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encoded}`,
      "Cache-Control": "private, max-age=300",
    },
  });
}

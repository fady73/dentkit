import { createAdminClient } from "@/lib/supabase/admin";
import { DriveQuotaError, drivePath, googleDriveConfigured, labAccessToken, uploadDriveFile } from "@/lib/drive";
import { REQUEST_BUCKET, fileExtension } from "@/lib/request-files";

type RequestFileRow = { id: string; path: string; name: string; mime: string; size_bytes: number };

// بعد القبول: ملفات الطلب بتتنقل من الـ bucket المؤقت لمسار ملفات الطلب العادي
// (درايف المعمل لو متربط، غير كده bucket order-files). لو النقل فشل الملف بيفضل مكانه والـ cron بيعيد المحاولة.
export async function moveRequestFilesToOrder(input: {
  requestId: string;
  labId: string;
  orderId: string;
}): Promise<{ moved: number; failed: number }> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("order_request_files")
    .select("id, path, name, mime, size_bytes")
    .eq("request_id", input.requestId)
    .is("moved_at", null);
  const rows = (data ?? []) as RequestFileRow[];
  if (!rows.length) return { moved: 0, failed: 0 };

  const drive = googleDriveConfigured() ? await labAccessToken(input.labId) : null;
  let driveUsable = Boolean(drive);
  let moved = 0;
  let failed = 0;

  for (const [index, row] of rows.entries()) {
    const downloaded = await admin.storage.from(REQUEST_BUCKET).download(row.path);
    if (downloaded.error || !downloaded.data) {
      console.error("[request-files] download failed", row.path, downloaded.error?.message);
      failed += 1;
      continue;
    }
    const blob = downloaded.data;
    let targetPath: string | null = null;

    if (drive && driveUsable) {
      try {
        const googleId = await uploadDriveFile(drive.token, drive.folderId, new File([blob], row.name, { type: row.mime }));
        targetPath = drivePath(googleId);
      } catch (error) {
        // الدرايف مليان أو واقع: نكمّل على Storage بدل ما نضيّع الملف
        console.error("[request-files] drive upload failed", error);
        if (error instanceof DriveQuotaError) driveUsable = false;
      }
    }

    if (!targetPath) {
      const extension = fileExtension(row.path);
      const path = `${input.labId}/${input.orderId}/${Date.now()}-${index + 1}${extension ? `.${extension}` : ""}`;
      const uploaded = await admin.storage.from("order-files").upload(path, blob, {
        contentType: row.mime || "application/octet-stream",
      });
      if (uploaded.error) {
        console.error("[request-files] storage upload failed", uploaded.error.message);
        failed += 1;
        continue;
      }
      targetPath = path;
    }

    const inserted = await admin.from("order_files").insert({
      lab_id: input.labId,
      order_id: input.orderId,
      path: targetPath,
      name: row.name.slice(0, 200),
      size_bytes: row.size_bytes,
    });
    if (inserted.error) {
      console.error("[request-files] order_files insert failed", inserted.error.message);
      failed += 1;
      continue;
    }

    await admin.from("order_request_files").update({ moved_at: new Date().toISOString() }).eq("id", row.id);
    await admin.storage.from(REQUEST_BUCKET).remove([row.path]);
    moved += 1;
  }

  return { moved, failed };
}

// مسح كل ملفات الطلب من الـ bucket المؤقت (رفض / انتهاء / ملفات يتيمة)
export async function purgeRequestFiles(labId: string, requestId: string): Promise<boolean> {
  const admin = createAdminClient();
  const prefix = `${labId}/${requestId}`;
  const { data: listed, error } = await admin.storage.from(REQUEST_BUCKET).list(prefix, { limit: 100 });
  if (error) return false;
  const paths = (listed ?? []).map((entry) => `${prefix}/${entry.name}`);
  if (paths.length) {
    const removed = await admin.storage.from(REQUEST_BUCKET).remove(paths);
    if (removed.error) return false;
  }
  await admin.from("order_request_files").delete().eq("request_id", requestId).is("moved_at", null);
  return true;
}

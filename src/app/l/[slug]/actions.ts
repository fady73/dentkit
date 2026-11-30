"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { convertLabPageRequest } from "@/lib/lab-page-orders-server";
import { moveRequestFilesToOrder } from "@/lib/request-files-server";
import { cairoToday } from "@/lib/domain/dates";
import { loadPublicLabPage } from "@/lib/lab-page-data";
import { SLUG_MAX, SLUG_PATTERN, coerceRequestInput, submitErrorMessage, validateRequest, type RequestInput } from "@/lib/lab-page";
import {
  REQUEST_BUCKET,
  REQUEST_MAX_BYTES,
  REQUEST_MAX_FILES,
  fileExtension,
  requestFileError,
  requestFilesError,
  requestMimeFor,
} from "@/lib/request-files";
import { clientIpFrom, finalizeToken, hashIp, hashPhone, verifyFinalizeToken } from "@/lib/request-security";
import { isOrderTrackToken, isRequestTrackToken } from "@/lib/request-tracking";
import { verifyTurnstile } from "@/lib/turnstile";

export type SubmitResult = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  requestId?: string;
  finalizeToken?: string;
  /** توكن رابط الطلب (توافق: بيحوّل لمتابعة الأوردر). مش موجود لو 046 لسه ما اتطبقتش. */
  trackToken?: string;
  /** الأوردر لو الطلب نزل وقت الإرسال: رقم الطلب ولينك متابعته (/track/[trackToken]). مش موجود لو الطلب محتاج مراجعة. */
  order?: { number: number | null; trackToken: string };
  /** رفع مباشر لـ Storage: index = ترتيب الملف في files */
  uploads?: { index: number; path: string; token: string }[];
};

/** أقل وقت منطقي لملء الفورم. مش حماية لوحده، بس بيقطع البوتات الغبية. */
const MIN_FILL_MS = 4000;

export async function submitLabPageRequest(input: {
  slug: string;
  request: RequestInput;
  files: { name: string; size: number }[];
  elapsedMs: number;
  /** honeypot: الإنسان مش بيشوفه ولا بيملاه */
  website: string;
  captcha: string;
}): Promise<SubmitResult> {
  // البوت بيملا كل الخانات: نرد بنجاح وهمي من غير ما نسجّل حاجة
  if (typeof input?.website === "string" && input.website.trim()) {
    return { ok: true };
  }
  if (!hasAdminKey()) {
    console.error("[lab-page] submit: SUPABASE_SERVICE_ROLE_KEY مش موجود");
    return { error: "الإرسال مش متاح دلوقتي. كلّم المعمل على الواتساب." };
  }
  if (!Number.isFinite(input.elapsedMs) || input.elapsedMs < MIN_FILL_MS) {
    return { error: "استنى ثواني وراجع البيانات، وبعدين ابعت تاني." };
  }

  const slug = String(input.slug ?? "");
  if (!SLUG_PATTERN.test(slug) || slug.length > SLUG_MAX) return { error: "الصفحة مش موجودة." };
  const page = await loadPublicLabPage(slug);
  if (!page || !page.canRequest) return { error: "المعمل مش بيستقبل طلبات من الصفحة دلوقتي." };

  const validation = validateRequest(coerceRequestInput(input.request), page, cairoToday());
  const files = Array.isArray(input.files)
    ? input.files.slice(0, REQUEST_MAX_FILES + 1).map((file) => ({
        name: String(file?.name ?? "").slice(0, 200),
        size: Number(file?.size ?? 0),
      }))
    : [];
  const filesProblem = requestFilesError(files);
  if (!validation.ok || filesProblem) {
    return {
      fieldErrors: { ...(validation.ok ? {} : validation.fieldErrors), ...(filesProblem ? { files: filesProblem } : {}) },
      error: "راجع الخانات المعلّمة باللون الأحمر.",
    };
  }

  const ip = clientIpFrom(await headers());
  if (!(await verifyTurnstile(String(input.captcha ?? ""), ip))) {
    return { error: "ما قدرناش نتأكد إنك مش برنامج. حدّث الصفحة وجرّب تاني." };
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("submit_lab_page_request", {
    p_slug: slug,
    p_ip_hash: hashIp(ip ?? "unknown"),
    p_phone_hash: hashPhone(validation.payload.doctor_phone),
    p_payload: validation.payload,
  });
  if (error) {
    const friendly = submitErrorMessage(error.message);
    if (friendly) return { error: friendly };
    console.error("[lab-page] submit_lab_page_request", error.message);
    return { error: "ما قدرناش نبعت الطلب. جرّب تاني بعد شوية أو كلّم المعمل على الواتساب." };
  }

  const created = data as { id?: string; lab_id?: string } | null;
  if (!created?.id || !created.lab_id) return { error: "ما قدرناش نبعت الطلب. جرّب تاني بعد شوية." };

  // الطلب بينزل أوردر في صفحة الطلبات على طول. لو ما نزلش (حد الباقة مثلًا) بيفضل محفوظ للمالك يراجعه.
  // الدكتور في الحالتين بيشوف "اتبعت" عادي، ولو نزل بياخد رقم الطلب ولينك متابعة الأوردر.
  // تحويل الطلب لأوردر وروابط رفع الملفات ولينك المتابعة مع بعض (مش ورا بعض) عشان "ابعت الطلب" يرد بسرعة
  const labId = created.lab_id;
  const requestId = created.id;
  const [converted, uploads, tracked] = await Promise.all([
    convertLabPageRequest(requestId, { trigger: "submit" }),
    signedUploads(admin, labId, requestId, files),
    admin.from("order_requests").select("track_token").eq("id", requestId).maybeSingle(),
  ]);
  let order: SubmitResult["order"];
  if (converted.ok) {
    const { data: row } = await admin
      .from("orders")
      .select("number, track_token")
      .eq("id", converted.orderId)
      .eq("lab_id", labId)
      .maybeSingle();
    const orderToken = (row as { track_token?: unknown } | null)?.track_token;
    const number = Number((row as { number?: unknown } | null)?.number ?? converted.orderNumber);
    if (isOrderTrackToken(orderToken)) {
      order = { number: Number.isInteger(number) && number > 0 ? number : null, trackToken: orderToken };
    }
  }

  const trackToken = (tracked.data as { track_token?: unknown } | null)?.track_token;

  revalidatePath("/orders");
  return {
    ok: true,
    requestId: created.id,
    finalizeToken: finalizeToken(created.id),
    trackToken: isRequestTrackToken(trackToken) ? trackToken : undefined,
    order,
    uploads,
  };
}

// روابط رفع موقّعة لكل ملف (مع بعض)
async function signedUploads(
  admin: ReturnType<typeof createAdminClient>,
  labId: string,
  requestId: string,
  files: { name: string; size: number }[],
): Promise<NonNullable<SubmitResult["uploads"]>> {
  const results = await Promise.all(
    files.map(async (meta, index) => {
      const extension = fileExtension(meta.name);
      if (!extension) return null;
      const path = `${labId}/${requestId}/${index + 1}-${randomBytes(6).toString("hex")}.${extension}`;
      const signed = await admin.storage.from(REQUEST_BUCKET).createSignedUploadUrl(path);
      if (signed.error || !signed.data) {
        console.error("[lab-page] signed upload url", signed.error?.message);
        return null;
      }
      return { index, path, token: signed.data.token };
    }),
  );
  return results.filter((item): item is NonNullable<typeof item> => item !== null);
}

// بعد ما المتصفح يرفع الملفات: نتأكد إنها موجودة وبالحجم والنوع المسموح، وبعدين نسجّلها على الطلب.
export async function finalizeLabPageRequest(input: {
  requestId: string;
  finalizeToken: string;
  paths: string[];
  names: string[];
}): Promise<{ ok: boolean; saved: number; rejected: number }> {
  const empty = { ok: false, saved: 0, rejected: 0 };
  if (!hasAdminKey()) return empty;
  const requestId = String(input.requestId ?? "");
  if (!/^[0-9a-f-]{36}$/.test(requestId)) return empty;
  if (!verifyFinalizeToken(requestId, String(input.finalizeToken ?? ""))) return empty;
  if (!Array.isArray(input.paths) || input.paths.length > REQUEST_MAX_FILES) return empty;

  const admin = createAdminClient();
  const { data: request } = await admin
    .from("order_requests")
    .select("id, lab_id, status, order_id, files_finalized_at, created_at")
    .eq("id", requestId)
    .maybeSingle();
  // الطلب غالبًا نزل أوردر قبل ما الملفات تترفع: بنسجّلها على الطلب وبعدين بننقلها للأوردر
  const converted = request?.status === "accepted" && Boolean(request.order_id);
  if (!request || (request.status !== "pending_review" && !converted) || request.files_finalized_at) return empty;
  if (Date.now() - Date.parse(request.created_at) > 30 * 60 * 1000) return empty;

  const prefix = `${request.lab_id}/${request.id}`;
  const { data: listed } = await admin.storage.from(REQUEST_BUCKET).list(prefix, { limit: 50 });
  const existing = new Map((listed ?? []).map((entry) => [entry.name, entry]));

  const rows: { request_id: string; lab_id: string; path: string; name: string; mime: string; size_bytes: number }[] = [];
  const toRemove: string[] = [];

  for (const [index, path] of input.paths.entries()) {
    if (typeof path !== "string" || !path.startsWith(`${prefix}/`)) continue;
    const objectName = path.slice(prefix.length + 1);
    if (objectName.includes("/")) continue;
    const entry = existing.get(objectName);
    if (!entry) continue;
    const size = Number((entry.metadata as { size?: number } | null)?.size ?? 0);
    const displayName = String(input.names?.[index] ?? objectName).slice(0, 200);
    // الامتداد بيتحقق من اسم الملف المخزّن (اللي السيرفر اختاره)، مش من اللي المتصفح بيقوله
    if (requestFileError({ name: objectName, size }) || size > REQUEST_MAX_BYTES) {
      toRemove.push(path);
      continue;
    }
    rows.push({
      request_id: request.id,
      lab_id: request.lab_id,
      path,
      name: displayName,
      mime: requestMimeFor(fileExtension(objectName) ?? ""),
      size_bytes: size,
    });
  }

  if (toRemove.length) await admin.storage.from(REQUEST_BUCKET).remove(toRemove);

  if (rows.length) {
    const inserted = await admin.from("order_request_files").insert(rows);
    if (inserted.error) {
      console.error("[lab-page] order_request_files insert", inserted.error.message);
      await admin.storage.from(REQUEST_BUCKET).remove(rows.map((row) => row.path));
      return { ok: false, saved: 0, rejected: input.paths.length };
    }
  }
  await admin.from("order_requests").update({ files_finalized_at: new Date().toISOString() }).eq("id", request.id);

  if (converted && rows.length) {
    const target = { requestId: request.id, labId: request.lab_id, orderId: String(request.order_id) };
    // لو النقل فشل، الـ cron بيعيد المحاولة على الطلبات اللي نزلت أوردر
    after(async () => {
      try {
        await moveRequestFilesToOrder(target);
      } catch (error) {
        console.error("[lab-page] move files", error instanceof Error ? error.message : error);
      }
    });
  }

  return { ok: true, saved: rows.length, rejected: input.paths.length - rows.length };
}

"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { featureBlockedMessage } from "@/lib/plan-access";
import { LOGO_BUCKET, logoUrlFor, normalizeSlugInput, slugError, validateLabPageSettings } from "@/lib/lab-page";

export type LabPageSaveResult = { ok?: boolean; error?: string; errors?: Record<string, string>; slug?: string };

const LOGO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const LOGO_MAX_BYTES = 2 * 1024 * 1024;

type DatabaseError = { code?: string; message?: string; details?: string | null; hint?: string | null };

function saveErrorMessage(error: DatabaseError): LabPageSaveResult {
  console.error("[lab-page] save failed", {
    code: error.code ?? "unknown",
    message: error.message ?? "unknown",
    details: error.details ?? null,
    hint: error.hint ?? null,
  });

  if (error.code === "23505") return { errors: { slug: "الرابط ده مستخدم لمعمل تاني. جرّب اسم تاني." }, error: "الرابط مستخدم." };
  if (error.message?.includes("slug_reserved")) return { errors: { slug: "الاسم ده محجوز، اختار اسم تاني." }, error: "الرابط محجوز." };
  if (error.code === "42501" || error.code === "PGRST301") {
    return { error: "معندكش صلاحية لحفظ صفحة المعمل. سجّل خروج وادخل تاني، ولو استمرت المشكلة كلم الدعم." };
  }
  if (error.code === "42P01" || error.code === "42703" || error.code === "PGRST204" || error.code === "PGRST205") {
    return { error: "إعدادات صفحة المعمل ناقصة على السيرفر. شغّل migration 044 ثم 048." };
  }
  if (error.code === "23514" || error.code === "22001" || error.code === "22P02") {
    return { error: "في بيانات غير مقبولة في الصفحة. راجع الحقول المعلّمة وحاول تاني." };
  }
  return { error: "حصلت مشكلة في حفظ الصفحة على السيرفر. جرّب تاني، ولو استمرت المشكلة كلم الدعم." };
}

function revalidatePage(slug?: string | null) {
  revalidatePath("/settings");
  if (slug) revalidatePath(`/l/${slug}`);
}

export async function saveLabPage(input: unknown): Promise<LabPageSaveResult> {
  const ctx = await requireOwner();
  const blocked = await featureBlockedMessage(ctx.lab.id, "lab_public_page");
  if (blocked) return { error: blocked };

  const result = validateLabPageSettings(input);
  if (!result.ok) return { errors: result.errors, error: "راجع الخانات المعلّمة باللون الأحمر." };

  const raw = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const logoPath = typeof raw.logoPath === "string" && raw.logoPath ? raw.logoPath : null;
  if (logoPath && !logoPath.startsWith(`${ctx.lab.id}/`)) return { error: "اللوجو مش صحيح. ارفعه تاني." };

  const supabase = await createClient();
  const { data: previous } = await supabase.from("lab_public_pages").select("slug, logo_path").eq("lab_id", ctx.lab.id).maybeSingle();

  const { error } = await supabase
    .from("lab_public_pages")
    .upsert({ lab_id: ctx.lab.id, ...result.row, logo_path: logoPath }, { onConflict: "lab_id" });
  if (error) return saveErrorMessage(error);

  const old = previous as { slug?: string; logo_path?: string | null } | null;
  if (old?.logo_path && old.logo_path !== logoPath && hasAdminKey()) {
    const removed = await createAdminClient().storage.from(LOGO_BUCKET).remove([old.logo_path]);
    if (removed.error) console.error("[lab-page] remove old logo", removed.error.message);
  }

  if (old?.slug && old.slug !== result.row.slug) revalidatePath(`/l/${old.slug}`);
  revalidatePage(result.row.slug);
  return { ok: true, slug: result.row.slug };
}

export async function checkSlugAvailable(value: string): Promise<{ ok: boolean; message: string }> {
  await requireOwner();
  const slug = normalizeSlugInput(String(value ?? ""));
  const problem = slugError(slug);
  if (problem) return { ok: false, message: problem };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("slug_available", { p_slug: slug });
  if (error) {
    console.error("[lab-page] slug_available", error.message);
    return { ok: false, message: "ما قدرناش نتأكد دلوقتي. هيتفحص وقت الحفظ." };
  }
  return data === true ? { ok: true, message: "الرابط متاح" } : { ok: false, message: "الرابط ده مستخدم لمعمل تاني." };
}

// اللوجو بيترفع بالـ service role (البكت عام للقراءة بس، ومفيش رفع من المتصفح).
// لو الصفحة محفوظة قبل كده بيتحدث على طول، وإلا بيتحفظ مع أول حفظ.
export async function uploadLabLogo(formData: FormData): Promise<{ ok?: boolean; error?: string; path?: string; url?: string }> {
  const ctx = await requireOwner();
  const blocked = await featureBlockedMessage(ctx.lab.id, "lab_public_page");
  if (blocked) return { error: blocked };
  if (!hasAdminKey()) return { error: "رفع اللوجو محتاج مفتاح السيرفر (SUPABASE_SERVICE_ROLE_KEY)." };

  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "اختار صورة." };
  const extension = LOGO_TYPES[file.type];
  if (!extension) return { error: "اللوجو لازم يكون JPG أو PNG أو WebP." };
  if (file.size > LOGO_MAX_BYTES) return { error: "اللوجو أكبر من 2 ميجا." };

  const path = `${ctx.lab.id}/logo-${randomBytes(5).toString("hex")}.${extension}`;
  const admin = createAdminClient();
  const uploaded = await admin.storage
    .from(LOGO_BUCKET)
    .upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, cacheControl: "31536000", upsert: false });
  if (uploaded.error) {
    console.error("[lab-page] logo upload", uploaded.error.message);
    return { error: "ما قدرناش نرفع اللوجو. اتأكد إن migration 044 اتطبقت وجرّب تاني." };
  }

  const supabase = await createClient();
  const { data: row } = await supabase.from("lab_public_pages").select("slug, logo_path").eq("lab_id", ctx.lab.id).maybeSingle();
  const existing = row as { slug: string; logo_path: string | null } | null;
  if (existing) {
    const { error } = await supabase.from("lab_public_pages").update({ logo_path: path }).eq("lab_id", ctx.lab.id);
    if (error) {
      console.error("[lab-page] logo save", error.message);
      await admin.storage.from(LOGO_BUCKET).remove([path]);
      return { error: "ما قدرناش نحفظ اللوجو. جرّب تاني." };
    }
    if (existing.logo_path && existing.logo_path !== path) await admin.storage.from(LOGO_BUCKET).remove([existing.logo_path]);
    revalidatePage(existing.slug);
  }
  return { ok: true, path, url: logoUrlFor(path, process.env.NEXT_PUBLIC_SUPABASE_URL) ?? undefined };
}

export async function removeLabLogo(): Promise<{ ok?: boolean; error?: string }> {
  const ctx = await requireOwner();
  const supabase = await createClient();
  const { data: row } = await supabase.from("lab_public_pages").select("slug, logo_path").eq("lab_id", ctx.lab.id).maybeSingle();
  const existing = row as { slug: string; logo_path: string | null } | null;
  if (!existing?.logo_path) return { ok: true };
  const { error } = await supabase.from("lab_public_pages").update({ logo_path: null }).eq("lab_id", ctx.lab.id);
  if (error) return { error: "ما قدرناش نشيل اللوجو. جرّب تاني." };
  if (hasAdminKey()) await createAdminClient().storage.from(LOGO_BUCKET).remove([existing.logo_path]);
  revalidatePage(existing.slug);
  return { ok: true };
}

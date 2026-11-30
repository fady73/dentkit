import type { SupabaseClient } from "@supabase/supabase-js";

// مفيش imports من next هنا عشان الـ proxy يقدر يستخدمه.
//
// أدمن المنصة بيتحدد من جدول platform_admins (migration 035) عن طريق دالة is_platform_admin().
// لحد ما 035 يتنفذ (الدالة مش موجودة) بنرجع مؤقتًا للإيميل ده عشان صاحب المنصة ما يتقفلش برّه.
// بعد ما 035 يتنفذ المسار ده مش بيشتغل أبدًا (الدالة موجودة)، وتقدر تمسحه.
const TRANSITIONAL_ADMIN_EMAIL = "fadykhayrat@gmail.com";

type RpcError = { code?: string; message?: string } | null;

function isMissingFunction(error: RpcError): boolean {
  if (!error) return false;
  return error.code === "PGRST202" || error.code === "42883" || /could not find the function/i.test(error.message ?? "");
}

/** هل المستخدم الحالي (صاحب الـ client) أدمن منصة؟ أي خطأ غير "الدالة مش موجودة" يعني لأ. */
export async function checkPlatformAdmin(supabase: SupabaseClient, email: string | null | undefined): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_platform_admin");
  if (error) {
    if (isMissingFunction(error)) {
      return Boolean(email) && (email as string).trim().toLowerCase() === TRANSITIONAL_ADMIN_EMAIL;
    }
    return false;
  }
  return data === true;
}

import { createBrowserClient } from "@supabase/ssr";

// عميل المتصفح: بيستخدم جلسة المستخدم الحالية (الـ RLS شغّالة). للـ Realtime بس.
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}

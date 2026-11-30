import { createClient } from "@supabase/supabase-js";

// anon من غير cookies: للصفحات العامة اللي بتتخزن (ISR) ومبتحتاجش جلسة.
export function createPublicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/session";

// صاحب المعمل بيطلب إلغاء التجديد: الاشتراك بيكمل لحد تاريخ الانتهاء وبعدين الحساب بيتقفل لحد ما يشترك تاني.
export async function cancelRenewal(): Promise<void> {
  const ctx = await requireOwner({ allowLocked: true });
  const supabase = await createClient();
  await supabase
    .from("labs")
    .update({ plan_cancel_requested_at: new Date().toISOString() })
    .eq("id", ctx.lab.id);
  revalidatePath("/subscription");
}

// التراجع عن طلب الإلغاء
export async function resumeRenewal(): Promise<void> {
  const ctx = await requireOwner({ allowLocked: true });
  const supabase = await createClient();
  await supabase.from("labs").update({ plan_cancel_requested_at: null }).eq("id", ctx.lab.id);
  revalidatePath("/subscription");
}

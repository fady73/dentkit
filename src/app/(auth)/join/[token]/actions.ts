"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { fail, text, type ActionState } from "@/lib/action-state";
import { acceptInvite } from "@/lib/invite-service";
import { createJoinPorts } from "@/lib/invite-ports";

// الفني بيعمل حسابه من لينك الدعوة، وبعدها بيدخل على طول
export async function joinWithInvite(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!hasAdminKey()) return fail("الدعوات مش شغالة دلوقتي. كلّم صاحب المعمل.");
  const email = text(formData, "email");
  const password = String(formData.get("password") ?? "");

  let result: Awaited<ReturnType<typeof acceptInvite>>;
  try {
    result = await acceptInvite(createJoinPorts(createAdminClient()), {
      token: text(formData, "token"),
      fullName: text(formData, "full_name"),
      email,
      password,
    });
  } catch (error) {
    console.error("[join]", error instanceof Error ? error.message : "unknown");
    return fail("حصلت مشكلة. جرّب تاني.");
  }
  if (!result.ok) return fail(result.message);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: result.email, password });
  if (error) redirect("/login");
  redirect("/orders");
}

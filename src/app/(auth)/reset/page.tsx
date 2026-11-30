import { redirect } from "next/navigation";
import { SubmitForm } from "@/components/submit-form";
import { PasswordField } from "@/components/password-field";
import { createClient } from "@/lib/supabase/server";
import { updatePassword } from "../actions";

export const metadata = { title: "كلمة مرور جديدة | DentKit" };

export default async function ResetPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/forgot");

  return (
    <>
      <h1 className="text-2xl font-semibold">كلمة مرور جديدة</h1>
      <p className="mb-8 mt-1 text-muted">اكتب كلمة المرور الجديدة لحسابك</p>

      <SubmitForm action={updatePassword} submitLabel="حفظ كلمة المرور" fullWidth className="space-y-5">
        <div>
          <span className="mb-1.5 block text-sm font-medium text-h-344054">كلمة المرور الجديدة</span>
          <PasswordField name="password" autoComplete="new-password" />
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-h-344054">تأكيد كلمة المرور</span>
          <PasswordField name="confirm" autoComplete="new-password" />
        </div>
      </SubmitForm>
    </>
  );
}

import Link from "next/link";
import { BellRing, KeyRound } from "lucide-react";
import { StaffPushOptIn } from "@/components/staff-push-opt-in";
import { Card, Field } from "@/components/ui";
import { PasswordField } from "@/components/password-field";
import { SubmitForm } from "@/components/submit-form";
import { requireSession } from "@/lib/session";
import { changeMyPassword } from "../settings/actions";

export const metadata = { title: "حسابي | DentKit" };

// صفحة لكل المستخدمين (مالك وفني): بيانات الحساب وتغيير الباسورد الشخصي بس.
export default async function ProfilePage() {
  const ctx = await requireSession();

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">حسابي</h1>
        <p className="mt-1 text-sm text-muted">
          {ctx.fullName} · {ctx.role === "owner" ? "صاحب المعمل" : "فني"} · {ctx.lab.name}
        </p>
        <p className="mt-0.5 text-[13px] text-muted" dir="ltr" style={{ textAlign: "right" }}>
          {ctx.email}
        </p>
      </div>

      <Card className="p-6">
        <h2 className="mb-1 flex items-center gap-2 text-base font-semibold">
          <BellRing size={18} />
          إشعارات الجهاز ده
        </h2>
        <p className="mb-4 text-[13px] text-muted">
          هتوصلك تنبيهات الطلبات والمستحقات على الموبايل أو الكمبيوتر ده حتى لو التطبيق مقفول. كل جهاز بتفعّله لوحده.
        </p>
        <StaffPushOptIn presentation="card" />
        <Link href="/notifications?tab=settings" className="mt-4 inline-block text-[13px] font-medium text-brand">
          اختار أنهي إشعارات توصلك
        </Link>
      </Card>

      <Card className="p-6">
        <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
          <KeyRound size={18} />
          تغيير كلمة المرور
        </h2>
        <SubmitForm action={changeMyPassword} submitLabel="حفظ كلمة المرور الجديدة" className="space-y-5">
          <Field label="كلمة المرور الحالية">
            <PasswordField name="current" autoComplete="current-password" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="كلمة المرور الجديدة" hint="8 حروف على الأقل">
              <PasswordField name="password" autoComplete="new-password" />
            </Field>
            <Field label="تأكيد الجديدة">
              <PasswordField name="confirm" autoComplete="new-password" />
            </Field>
          </div>
        </SubmitForm>
      </Card>
    </div>
  );
}

import Link from "next/link";
import { SubmitForm } from "@/components/submit-form";
import { PasswordField } from "@/components/password-field";
import { Banner, Field, inputClass } from "@/components/ui";
import { signIn } from "../actions";

export const metadata = { title: "دخول | DentKit" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;

  return (
    <>
      <h1 className="text-2xl font-semibold">أهلاً بيك</h1>
      <p className="mb-8 mt-1 text-muted">ادخل على حساب المعمل</p>

      {error === "link" ? <Banner tone="warn">الرابط منتهي أو اتفتح قبل كده. اطلب رابط جديد.</Banner> : null}

      <SubmitForm action={signIn} submitLabel="دخول" fullWidth className="space-y-5">
        <input type="hidden" name="next" value={next ?? ""} />
        <Field label="البريد">
          <input name="email" type="email" autoComplete="email" required className={inputClass} dir="ltr" />
        </Field>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-sm font-medium text-h-344054">كلمة المرور</span>
            <Link href="/forgot" className="text-[13px] text-brand hover:underline">
              نسيت كلمة المرور؟
            </Link>
          </div>
          <PasswordField name="password" autoComplete="current-password" />
        </div>
      </SubmitForm>

      <p className="mt-6 text-center text-sm text-muted">
        معندكش حساب؟{" "}
        <Link href="/signup" className="font-medium text-brand hover:underline">
          أنشئ حساب للمعمل
        </Link>
      </p>
    </>
  );
}

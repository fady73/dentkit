import Link from "next/link";
import { SubmitForm } from "@/components/submit-form";
import { Field, inputClass } from "@/components/ui";
import { requestReset } from "../actions";

export const metadata = { title: "نسيت كلمة المرور | DentKit" };

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">نسيت كلمة المرور؟</h1>
      <p className="mb-8 mt-1 text-muted">هنبعتلك رابط على بريدك</p>

      <SubmitForm action={requestReset} submitLabel="ابعت الرابط" fullWidth className="space-y-5">
        <Field label="البريد">
          <input name="email" type="email" autoComplete="email" required className={inputClass} dir="ltr" />
        </Field>
      </SubmitForm>

      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="font-medium text-brand hover:underline">
          رجوع للدخول
        </Link>
      </p>
    </>
  );
}

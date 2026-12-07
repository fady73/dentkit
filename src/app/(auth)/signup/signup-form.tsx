"use client";

import { useActionState, useState } from "react";
import { PasswordField } from "@/components/password-field";
import { GeoFields } from "@/components/geo-fields";
import { Field, buttonClass, inputClass } from "@/components/ui";
import { signUp, type SignupState } from "../actions";
import clsx from "clsx";

// 4 أجزاء: طول، حروف كبيرة وصغيرة، أرقام، رموز
function strength(password: string): number {
  let score = 0;
  if (password.length >= 8) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score++;
  return score;
}

export function SignupForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState<SignupState, FormData>(signUp, null);
  const [password, setPassword] = useState("");
  const errors = state?.fieldErrors ?? {};
  const score = strength(password);

  if (state?.ok) {
    return (
      <div className="rounded-xl border border-h-abefc6 bg-h-ecfdf3 p-5 text-ok">
        <p className="font-medium">{state.ok}</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="اسم المعمل" error={errors.lab_name}>
        <input name="lab_name" required className={inputClass} />
      </Field>
      <Field label="اسمك" error={errors.full_name}>
        <input name="full_name" autoComplete="name" required className={inputClass} />
      </Field>
      <GeoFields governorateDefault="أسيوط" cityDefault="أسيوط" />
      <Field label="رقم الموبايل" error={errors.phone}>
        <input name="phone" inputMode="tel" autoComplete="tel" required className={inputClass} dir="ltr" placeholder="01012345678" />
      </Field>
      <Field label="البريد" error={errors.email}>
        <input name="email" type="email" autoComplete="email" required className={inputClass} dir="ltr" />
      </Field>
      <div>
        <span className="mb-1.5 block text-sm font-medium text-h-344054">كلمة المرور</span>
        <PasswordField name="password" autoComplete="new-password" onValue={setPassword} />
        <div className="mt-2 flex gap-1.5" aria-hidden>
          {[1, 2, 3, 4].map((part) => (
            <span
              key={part}
              className={clsx(
                "h-1.5 flex-1 rounded-full",
                score >= part ? (score <= 1 ? "bg-danger" : score <= 2 ? "bg-warn" : "bg-ok") : "bg-line",
              )}
            />
          ))}
        </div>
        {errors.password ? <span className="mt-1 block text-[13px] text-danger">{errors.password}</span> : null}
      </div>
      <div>
        <span className="mb-1.5 block text-sm font-medium text-h-344054">تأكيد كلمة المرور</span>
        <PasswordField name="confirm" autoComplete="new-password" />
        {errors.confirm ? <span className="mt-1 block text-[13px] text-danger">{errors.confirm}</span> : null}
      </div>
      <div>
        <label className="flex items-start gap-2 text-sm text-h-344054">
          <input type="checkbox" name="terms" className="mt-0.5 size-4 accent-brand" />
          أوافق على شروط الاستخدام وسياسة الخصوصية
        </label>
        {errors.terms ? <span className="mt-1 block text-[13px] text-danger">{errors.terms}</span> : null}
      </div>

      {state?.error ? (
        <p role="alert" className="rounded-lg border border-h-fda29b bg-h-fef3f2 px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      ) : null}

      <button type="submit" disabled={pending} className={clsx(buttonClass("primary"), "w-full")}>
        {pending ? "لحظة..." : "إنشاء الحساب"}
      </button>
    </form>
  );
}

import Link from "next/link";
import { SubmitForm } from "@/components/submit-form";
import { PasswordField } from "@/components/password-field";
import { Banner, Field, buttonClass, inputClass } from "@/components/ui";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { getSessionState } from "@/lib/session";
import { INVITE_STATE_TEXT, inviteState, isInviteToken } from "@/lib/invite-service";
import { createJoinPorts } from "@/lib/invite-ports";
import { PASSWORD_MIN } from "@/lib/team-service";
import { signOut } from "../../actions";
import { joinWithInvite } from "./actions";

export const metadata = { title: "انضم لفريق المعمل | DentKit", robots: { index: false, follow: false } };

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = hasAdminKey() && isInviteToken(token) ? await createJoinPorts(createAdminClient()).findInvite(token) : null;
  const state = inviteState(invite, new Date());

  if (state !== "ok" || !invite) {
    return (
      <>
        <h1 className="text-2xl font-semibold">لينك الدعوة مش شغّال</h1>
        <p className="mb-8 mt-2 leading-7 text-muted">{INVITE_STATE_TEXT[state === "ok" ? "missing" : state]}</p>
        <Link href="/login" className={buttonClass("secondary")}>
          صفحة الدخول
        </Link>
      </>
    );
  }

  // حد داخل بحساب تاني على نفس المتصفح: يخرج الأول عشان الحساب الجديد ما يتلخبطش معاه
  const session = await getSessionState();
  if (session.state !== "anonymous") {
    return (
      <>
        <h1 className="text-2xl font-semibold">انضم لمعمل {invite.labName}</h1>
        <p className="mb-6 mt-2 leading-7 text-muted">
          إنت داخل دلوقتي بحساب تاني على المتصفح ده. اخرج الأول وافتح اللينك تاني عشان تعمل حسابك كفني.
        </p>
        <form action={signOut}>
          <button className={buttonClass("primary")}>خروج</button>
        </form>
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">انضم لمعمل {invite.labName}</h1>
      <p className="mb-6 mt-1 text-muted">صاحب المعمل دعاك تشتغل معاه على DentKit. اعمل حسابك في دقيقة.</p>
      <Banner tone="ok">هتشوف طلبات المعمل وتحدّث حالتها. الأسعار والحسابات لصاحب المعمل بس.</Banner>

      <SubmitForm action={joinWithInvite} submitLabel="اعمل حسابي وادخل" fullWidth className="space-y-5">
        <input type="hidden" name="token" value={token} />
        <Field label="اسمك">
          <input name="full_name" autoComplete="name" required minLength={2} maxLength={80} className={inputClass} />
        </Field>
        <Field label="البريد">
          <input name="email" type="email" autoComplete="email" required className={inputClass} dir="ltr" />
        </Field>
        <Field label="كلمة المرور" hint={`${PASSWORD_MIN} حروف على الأقل. هتدخل بيها بعد كده.`}>
          <PasswordField name="password" autoComplete="new-password" />
        </Field>
      </SubmitForm>

      <p className="mt-6 text-center text-sm text-muted">
        عندك حساب بالفعل؟{" "}
        <Link href="/login" className="font-medium text-brand hover:underline">
          ادخل
        </Link>
      </p>
    </>
  );
}

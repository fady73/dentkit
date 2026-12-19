import { redirect } from "next/navigation";
import { getSessionState } from "@/lib/session";
import { getLabAccess } from "@/lib/plan-access";
import { signOut } from "../(auth)/actions";
import { buttonClass } from "@/components/ui";

export const metadata = { title: "الحساب مقفول | DentKit" };

// الفني بيوصل هنا لما تجربة المعمل أو اشتراكه يخلص. المالك بيروح صفحة الاشتراك على طول.
export default async function ExpiredPage() {
  const session = await getSessionState();
  if (session.state === "anonymous") redirect("/login");
  if (session.state === "no-lab") redirect("/no-lab");
  if (session.state === "suspended") redirect("/suspended");
  if (session.ctx.role === "owner") redirect("/subscription");
  if (!(await getLabAccess(session.ctx.lab.id)).locked) redirect("/orders");

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="max-w-md rounded-xl border border-line bg-h-ffffff p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold">الحساب مقفول</h1>
        <p className="mt-2 leading-7 text-muted">
          فترة التجربة أو اشتراك معمل «{session.ctx.lab.name}» خلصت. بياناتك محفوظة، وهترجع تشتغل أول ما صاحب المعمل
          يشترك.
        </p>
        <form action={signOut} className="mt-6">
          <button className={buttonClass("secondary")}>خروج</button>
        </form>
      </div>
    </main>
  );
}

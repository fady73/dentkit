import { redirect } from "next/navigation";
import { getSessionState } from "@/lib/session";
import { signOut } from "../(auth)/actions";
import { buttonClass } from "@/components/ui";

export default async function NoLabPage() {
  const session = await getSessionState();
  if (session.state === "anonymous") redirect("/login");
  if (session.state === "ready") redirect("/today");
  if (session.state === "suspended") redirect("/suspended");

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="max-w-md rounded-xl border border-line bg-h-ffffff p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold">الحساب مش مربوط بمعمل</h1>
        <p className="mt-2 text-muted">
          الحساب {session.email} مش مفعّل في أي معمل، أو اتوقف. كلّم صاحب المعمل.
        </p>
        <form action={signOut} className="mt-6">
          <button className={buttonClass("secondary")}>خروج</button>
        </form>
      </div>
    </main>
  );
}

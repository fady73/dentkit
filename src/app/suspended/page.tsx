import { redirect } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { getSessionState } from "@/lib/session";
import { signOut } from "../(auth)/actions";
import { buttonClass } from "@/components/ui";
import { CONTACT_WHATSAPP } from "@/lib/plan-upgrade";
import { whatsAppLink } from "@/lib/domain/phone";

export const metadata = { title: "المعمل موقوف | DentKit" };

export default async function SuspendedPage() {
  const session = await getSessionState();
  if (session.state === "anonymous") redirect("/login");
  if (session.state === "ready") redirect("/today");
  if (session.state === "no-lab") redirect("/no-lab");

  const message = `أنا صاحب معمل ${session.labName} والمعمل ظاهر عندي موقوف. ممكن نعرف السبب؟`;

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="max-w-md rounded-xl border border-line bg-h-ffffff p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold">المعمل موقوف</h1>
        <p className="mt-2 leading-7 text-muted">
          معمل «{session.labName}» موقوف مؤقتًا. بياناتك محفوظة، وهترجع تشتغل أول ما الإيقاف يتفك. كلّمنا عشان نساعدك.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <a
            href={whatsAppLink(CONTACT_WHATSAPP, message)}
            target="_blank"
            rel="noreferrer"
            className={buttonClass("primary")}
          >
            <MessageCircle size={18} />
            كلّمنا على واتساب
          </a>
          <form action={signOut}>
            <button className={buttonClass("secondary")}>خروج</button>
          </form>
        </div>
      </div>
    </main>
  );
}

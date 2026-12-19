import { WifiOff } from "lucide-react";
import { buttonClass } from "@/components/ui";

export const metadata = { title: "مفيش نت | DentKit" };
// الصفحة دي بيخزنها الـ service worker وقت تثبيت التطبيق، فلازم تكون ثابتة ومن غير أي بيانات للمعمل.
export const dynamic = "force-static";

// الزرار لينك عادي (مش JavaScript): وإحنا من غير نت ملفات الجافاسكريبت ممكن ما تكونش متخزنة.
export default function OfflinePage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="max-w-md rounded-xl border border-line bg-h-ffffff p-8 text-center shadow-sm">
        <WifiOff className="mx-auto h-10 w-10 text-muted" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold">مفيش اتصال بالإنترنت</h1>
        <p className="mt-2 leading-7 text-muted">
          DentKit محتاج نت عشان يعرض الطلبات والحسابات. اتأكد من الواي فاي أو الباقة وجرّب تاني، وبياناتك كلها محفوظة.
        </p>
        <a href="/today" className={`${buttonClass("primary")} mt-6`}>
          جرّب تاني
        </a>
      </div>
    </main>
  );
}

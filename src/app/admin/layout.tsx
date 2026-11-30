import Link from "next/link";
import { notFound } from "next/navigation";
import { LogOut, ShieldCheck } from "lucide-react";
import { Banner } from "@/components/ui";
import { ThemeToggle } from "@/components/theme-toggle";
import { currentPlatformAdmin } from "@/lib/platform-admin";
import { hasAdminKey } from "@/lib/supabase/admin";
import { signOut } from "../(auth)/actions";

export const metadata = { title: "أدمن المنصة | DentKit", robots: { index: false, follow: false } };

const LINKS = [
  { href: "/admin", label: "المعامل" },
  { href: "/admin/support", label: "تذاكر الدعم" },
  { href: "/admin/audit", label: "سجل المراجعة" },
];

// أي حد مش في platform_admins بياخد 404 (والـ proxy بيعمل نفس الشيء قبل ما نوصل هنا).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await currentPlatformAdmin();
  if (!admin) notFound();

  return (
    <div className="min-h-screen bg-page">
      <header className="border-b border-line bg-h-ffffff">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 md:px-6">
          <span className="flex size-9 items-center justify-center rounded-lg bg-h-e9edff text-brand">
            <ShieldCheck size={20} />
          </span>
          <nav className="flex flex-1 flex-wrap items-center gap-1 text-sm font-medium">
            {LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="rounded-lg px-3 py-2 hover:bg-page">
                {link.label}
              </Link>
            ))}
          </nav>
          <span className="hidden text-[13px] text-muted md:inline" dir="ltr">
            {admin.email}
          </span>
          <ThemeToggle />
          <form action={signOut}>
            <button aria-label="تسجيل الخروج" className="flex size-10 items-center justify-center rounded-lg text-muted hover:bg-page">
              <LogOut size={18} className="rtl-flip" />
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4 md:p-6">
        {hasAdminKey() ? (
          children
        ) : (
          <Banner tone="warn">SUPABASE_SERVICE_ROLE_KEY مش موجود في إعدادات السيرفر، فلوحة الأدمن مش هتشتغل.</Banner>
        )}
      </main>
    </div>
  );
}

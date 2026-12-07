import Link from "next/link";
import { SignupForm } from "./signup-form";

export const metadata = { title: "إنشاء حساب | DentKit" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="text-2xl font-semibold">سجّل معملك</h1>
      <p className="mb-6 mt-1 text-muted">جرّب النظام ببلاش</p>
      <SignupForm next={next} />
      <p className="mt-6 text-center text-sm text-muted">
        عندك حساب؟{" "}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="font-medium text-brand hover:underline">
          دخول
        </Link>
      </p>
    </>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";
import { LEGAL_CONTACT_EMAIL, LEGAL_UPDATED } from "@/lib/legal";

export function LegalShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-h-f6f7f9 px-5 py-10">
      <div className="mx-auto max-w-3xl rounded-2xl border border-h-e6e8ec bg-h-ffffff p-8 shadow-sm">
        <Link href="/login" className="text-sm font-medium text-h-0f6e6b">
          صفحة الدخول
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-[#0b2e2d]">{title}</h1>
        <p className="mt-1 text-xs text-h-667085">آخر تحديث: {LEGAL_UPDATED}</p>
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold text-[#0b2e2d]">{title}</h2>
      <div className="mt-2 space-y-2 text-[15px] leading-7 text-h-3e4948">{children}</div>
    </section>
  );
}

export function ContactLine() {
  if (LEGAL_CONTACT_EMAIL) {
    return (
      <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="font-medium text-h-0f6e6b underline">
        {LEGAL_CONTACT_EMAIL}
      </a>
    );
  }
  return <span>تواصل مع المعمل اللي بتتعامل معاه مباشرة.</span>;
}

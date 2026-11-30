import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DoctorCaseForm } from "@/components/doctor-case-form";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "إرسال حالة",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type IntakeItem = { code: string; name: string };
type IntakeForm = {
  lab_name: string;
  allowed: boolean;
  has_doctors?: boolean;
  doctors?: unknown[];
  catalog: IntakeItem[];
};

export default async function SendCasePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (token.length < 8 || token.length > 80) notFound();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_lab_case_form", { p_token: token });
  if (error || !data) notFound();
  const form = data as IntakeForm;
  const ready = form.allowed && form.catalog.length > 0;

  return (
    <main className="min-h-screen bg-page px-4 py-6 sm:py-10">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <header className="overflow-hidden rounded-3xl bg-brand px-6 py-7 text-white shadow-md">
          <p className="text-sm font-medium text-white/75">DentKit</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{form.lab_name}</h1>
          <p className="mt-2 max-w-md text-sm leading-6 text-white/85">
            اكتب اسمك وموبايلك، واملأ الحالة. المعمل هيستلمها من غير ما تكلمه.
          </p>
        </header>

        {!form.allowed ? (
          <section className="rounded-2xl bg-h-ffffff p-8 text-center shadow-sm">
            <p className="text-lg font-medium">الرابط ده مش متاح دلوقتي.</p>
            <p className="mt-2 text-sm text-muted">كلم المعمل لو محتاج تبعت حالة.</p>
          </section>
        ) : !ready ? (
          <section className="rounded-2xl bg-h-ffffff p-8 text-center shadow-sm">
            <p className="text-lg font-medium">المعمل لسه مكمّلش البيانات.</p>
            <p className="mt-2 text-sm text-muted">لازم يتضاف تركيبات في الكتالوج الأول، وبعدين تقدر تبعت الحالة.</p>
          </section>
        ) : (
          <DoctorCaseForm token={token} catalog={form.catalog} />
        )}
      </div>
    </main>
  );
}

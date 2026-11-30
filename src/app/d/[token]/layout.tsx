import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DoctorTabBar } from "@/components/doctor-tab-bar";
import { PushOptIn } from "@/components/push-opt-in";
import { resolveDoctorLink } from "@/lib/doctor-link";
import { hasFeature } from "@/lib/plans";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "DentKit",
    robots: { index: false, follow: false },
    referrer: "no-referrer",
    manifest: `/d/${token}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: "DentKit" },
  };
}

function hello(name: string) {
  const clean = name.replace(/^د\.?\s*/, "").trim();
  return `د. ${clean || name}`;
}

export default async function DoctorLinkLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const doctor = await resolveDoctorLink(token);
  if (!doctor) notFound();
  const initial = doctor.labName.trim().charAt(0) || "م";

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_right,_color-mix(in_srgb,var(--color-brand)_10%,transparent),transparent_34rem)] bg-page">
      <header className="border-b border-line/70 bg-h-ffffff/90 px-4 py-3 backdrop-blur md:px-6 md:py-4">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand text-lg font-semibold text-white shadow-sm shadow-brand/25 md:size-12">
            {initial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm text-muted">{doctor.labName}</p>
            <h1 className="truncate text-lg font-semibold">أهلا {hello(doctor.doctorName)}</h1>
          </div>
        </div>
      </header>
      {hasFeature(doctor.access, "doctor_push") ? (
        <div className="mx-auto w-full max-w-5xl px-4 md:px-6">
          <PushOptIn kind="doctor" token={token} labName={doctor.labName} presentation="banner" />
        </div>
      ) : null}
      <main className="mx-auto w-full max-w-5xl px-4 py-5 pb-28 md:px-6 md:py-8 md:pb-32">{children}</main>
      <DoctorTabBar token={token} intake={hasFeature(doctor.access, "doctor_intake")} />
    </div>
  );
}

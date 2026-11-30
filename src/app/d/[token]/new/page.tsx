import { notFound } from "next/navigation";
import { DoctorNewForm } from "@/components/doctor-new-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveDoctorLink } from "@/lib/doctor-link";
import { hasFeature } from "@/lib/plans";

export default async function DoctorNewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const doctor = await resolveDoctorLink(token);
  if (!doctor) notFound();
  if (!hasFeature(doctor.access, "doctor_intake")) {
    return <p className="rounded-2xl bg-h-ffffff px-4 py-6 text-sm leading-7 text-muted">إرسال الطلبات من اللينك مش متاح في الباقة الحالية. كلم المعمل.</p>;
  }

  const admin = createAdminClient();
  const { data } = await admin
    .from("work_types")
    .select("code, name")
    .eq("lab_id", doctor.labId)
    .eq("is_active", true)
    .order("sort_order");
  const procedures = data ?? [];
  if (!procedures.length) {
    return <p className="rounded-2xl bg-h-ffffff px-4 py-6 text-sm text-muted">المعمل لسه مفعّلش التركيبات. كلمهم الأول.</p>;
  }

  return (
    <div className="rounded-2xl bg-h-ffffff p-4 shadow-sm">
      <h2 className="mb-4 text-lg font-semibold">طلب جديد</h2>
      <DoctorNewForm token={token} procedures={procedures} />
    </div>
  );
}

import { FeatureLock } from "@/components/feature-lock";
import { LabPageView } from "@/components/lab-page/lab-page-view";
import { Banner } from "@/components/ui";
import { logoUrlFor, settingsFromRow, settingsToPublicPage } from "@/lib/lab-page";
import type { LabAccess } from "@/lib/plan-access";
import { hasFeature } from "@/lib/plans";
import { getAppUrl } from "@/lib/origin";
import { createClient } from "@/lib/supabase/server";
import type { LabRow } from "@/lib/types";
import { LabPageEditor } from "./lab-page-editor";

export async function LabPagePanel({
  lab,
  governorate,
  access,
}: {
  lab: LabRow;
  governorate: string | null;
  access: LabAccess;
}) {
  const labInfo = { name: lab.name, city: lab.city ?? null, governorate };

  if (!hasFeature(access, "lab_public_page")) {
    // معاينة تجريبية بالخدمات الأساسية عشان المالك يشوف هياخد إيه لما يرقّي
    const demo = settingsToPublicPage(
      { ...settingsFromRow(null, { id: lab.id, name: lab.name, phone: lab.phone ?? null, address: lab.address ?? null }), acceptRequests: false },
      labInfo,
      null,
    );
    return (
      <div className="space-y-5 p-6">
        <FeatureLock feature="lab_public_page" labName={lab.name} current={access.plan} isOwner />
        <div className="pointer-events-none relative mx-auto max-h-[520px] max-w-[390px] select-none overflow-hidden rounded-[2rem] border-8 border-slate-900 opacity-90">
          <LabPageView mode="frame" page={{ ...demo, tagline: demo.tagline ?? "صفحة معملك: الدكاترة يطلبوا منك من غير حساب" }} />
          <span className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-white to-transparent" />
        </div>
      </div>
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("lab_public_pages").select("*").eq("lab_id", lab.id).maybeSingle();
  if (error) {
    console.error("[lab-page] load settings", error.code, error.message);
    return (
      <div className="p-6">
        <Banner tone="warn">صفحة المعمل محتاجة migration 044 في Supabase. بعد ما تتطبق، الإعدادات هتظهر هنا.</Banner>
      </div>
    );
  }

  const row = (data ?? null) as Record<string, unknown> | null;
  const initial = settingsFromRow(row, { id: lab.id, name: lab.name, phone: lab.phone ?? null, address: lab.address ?? null });
  return (
    <LabPageEditor
      initial={initial}
      initialLogoUrl={logoUrlFor(initial.logoPath, process.env.NEXT_PUBLIC_SUPABASE_URL)}
      saved={Boolean(row)}
      appUrl={await getAppUrl()}
      lab={labInfo}
    />
  );
}

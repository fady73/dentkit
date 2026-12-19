import type { Metadata } from "next";
import Link from "next/link";
import { Eye } from "lucide-react";
import { LabPageView } from "@/components/lab-page/lab-page-view";
import { LabPageUnavailable } from "@/components/lab-page/lab-page-unavailable";
import { LabRequestForm } from "@/components/lab-page/request-form";
import { loadOwnLabPagePreview, loadPublicLabPage } from "@/lib/lab-page-data";
import { getAppUrl } from "@/lib/origin";
import { turnstileEnabled, turnstileSiteKey } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

function cleanSlug(raw: string): string {
  try {
    return decodeURIComponent(raw).toLowerCase();
  } catch {
    return raw.toLowerCase();
  }
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const slug = cleanSlug((await params).slug);
  const page = await loadPublicLabPage(slug);
  if (!page) return { title: "الصفحة غير متاحة حاليًا", robots: { index: false, follow: false } };
  const title = `${page.name} | ابعت طلبك أونلاين`;
  const description =
    page.tagline ??
    page.description?.slice(0, 160) ??
    `ابعت طلب شغل لـ ${page.name}${page.city ? ` في ${page.city}` : ""} من غير حساب: اختار الخدمة والأسنان واللون وارفع الصور.`;
  const url = `${await getAppUrl()}/l/${page.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", locale: "ar_EG", siteName: "DentKit" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function LabPublicPage({ params }: Params) {
  const slug = cleanSlug((await params).slug);
  const page = await loadPublicLabPage(slug);
  const siteKey = turnstileEnabled() ? turnstileSiteKey() : null;

  if (page) {
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "DentalLaboratory",
      name: page.name,
      description: page.tagline ?? page.description ?? undefined,
      url: `${await getAppUrl()}/l/${page.slug}`,
      telephone: page.phone ?? page.whatsapp ?? undefined,
      address: page.address || page.city
        ? {
            "@type": "PostalAddress",
            streetAddress: page.address ?? undefined,
            addressLocality: page.city ?? undefined,
            addressRegion: page.governorate ?? undefined,
            addressCountry: "EG",
          }
        : undefined,
      image: page.logoUrl ?? undefined,
    };
    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
        />
        <LabPageView page={page} form={<LabRequestForm page={page} siteKey={siteKey} />} />
      </>
    );
  }

  // مش منشورة: صاحب المعمل بس يشوف معاينة، أي حد تاني يشوف "غير متاحة"
  const preview = await loadOwnLabPagePreview();
  if (preview && preview.slug === slug) {
    const reason = !preview.planOk
      ? "الصفحة مش متاحة للدكاترة لأن الاشتراك مش مفعّل. اشترك عشان تبقى متاحة."
      : !preview.isPublished
        ? "الصفحة لسه مش منشورة، فالدكاترة شايفين «غير متاحة»."
        : "الصفحة دي معاينة.";
    return (
      <LabPageView
        page={preview}
        form={<LabRequestForm page={preview} preview />}
        banner={
          <div className="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-slate-900 px-4 py-2.5 text-center text-[13px] text-white">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Eye size={15} />
              معاينة صاحب المعمل
            </span>
            <span className="text-white/75">{reason}</span>
            <Link href="/settings?tab=page" className="font-semibold text-amber-300 underline underline-offset-4">
              افتح الإعدادات
            </Link>
          </div>
        }
      />
    );
  }

  return <LabPageUnavailable />;
}

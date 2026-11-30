import type { Metadata } from "next";
import { RequestTrackRoute } from "@/components/lab-page/request-track-route";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "متابعة طلبك",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function LabRequestTrackPage({
  params,
}: {
  params: Promise<{ slug: string; token: string }>;
}) {
  const { slug: rawSlug, token } = await params;
  const slug = decodeURIComponent(rawSlug).toLowerCase();

  // نزل أوردر = تحويل لمتابعة الأوردر. غير كده ما نعرضش الطلب تحت اسم معمل مختلف لو الرابط اتكتب يدويًا.
  return <RequestTrackRoute token={token} slug={slug} />;
}

import type { Metadata } from "next";
import { RequestTrackRoute } from "@/components/lab-page/request-track-route";

export const dynamic = "force-dynamic";

// الرابط سري: مفيش فهرسة ومفيش إرسال الـ referrer
export const metadata: Metadata = {
  title: "متابعة طلبك",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// رابط طلب صفحة المعمل القديم: بيحوّل لمتابعة الأوردر (/track/[order_token]) أول ما الطلب ينزل أوردر.
export default async function RequestTrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <RequestTrackRoute token={token} />;
}

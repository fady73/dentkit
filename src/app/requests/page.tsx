import { permanentRedirect } from "next/navigation";
import { legacyRequestsTarget } from "@/lib/doctor-requests-url";

// صفحة «طلبات الدكاترة» اتلغت: طلبات صفحة المعمل بقت أوردرات عادية في /orders (فلتر "من صفحة المعمل").
// الصفحة دي بس عشان البوكمارك ورسايل الواتساب والإشعارات القديمة تفضل شغّالة (308 دايم).
export const dynamic = "force-dynamic";

export default function LegacyRequestsRedirect() {
  permanentRedirect(legacyRequestsTarget());
}

import { permanentRedirect } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { RequestTrackPending } from "@/components/lab-page/request-track-pending";
import { RequestTrackUnavailable } from "@/components/lab-page/request-track-unavailable";
import { resolveRequestTrackToken } from "@/lib/request-tracking-data";

// رابط الطلب (/track/r/[token] و/l/[slug]/track/[token]) بقى توافق بس: نزل أوردر = تحويل دائم لمتابعة الأوردر،
// لسه = "طلبك اتسجل" وبتتحدّث كل 20 ثانية لحد ما المالك يحوّله من «طلبات محتاجة مراجعة» فتتحوّل لوحدها.
export async function RequestTrackRoute({ token, slug = null }: { token: string; slug?: string | null }) {
  const result = await resolveRequestTrackToken(token, slug);
  if (result.kind === "redirect") permanentRedirect(result.path);
  if (result.kind === "unavailable") return <RequestTrackUnavailable reason={result.reason} />;
  return (
    <>
      {result.kind === "pending" ? <AutoRefresh everySeconds={20} /> : null}
      <RequestTrackPending state={result.kind} lab={result.lab} />
    </>
  );
}

import { cache } from "react";
import { headers } from "next/headers";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { clientIpFrom, hashIp } from "@/lib/request-security";
import {
  isOrderTrackToken,
  isRequestTrackToken,
  parseRequestTracking,
  resolveRequestTrack,
  type RequestTrackResolution,
  type TrackingResult,
} from "@/lib/request-tracking";

// متابعة طلب الدكتور بالتوكن السري. السيرفر بس بينادي get_request_tracking (service_role) ومعاه hash الـ IP
// عشان المحاولات الغلط تتحسب. التوكن اللي شكله غلط مبيوصلش للداتابيز أصلًا.
export const loadRequestTracking = cache(async (token: string): Promise<TrackingResult> => {
  if (!isRequestTrackToken(token)) return { kind: "not_found" };
  if (!hasAdminKey()) {
    console.error("[track-request] SUPABASE_SERVICE_ROLE_KEY مش موجود");
    return { kind: "error" };
  }
  const ip = clientIpFrom(await headers());
  const { data, error } = await createAdminClient().rpc("get_request_tracking", {
    p_token: token,
    p_ip_hash: hashIp(ip ?? "unknown"),
  });
  if (error) {
    console.error("[track-request] get_request_tracking", error.code, error.message);
    return { kind: "error" };
  }
  return parseRequestTracking(data, process.env.NEXT_PUBLIC_SUPABASE_URL);
});

/** توكن متابعة الأوردر اللي الطلب نزل فيه. بيتنادي بس بعد ما get_request_tracking يأكد التوكن (والحد بتاعه). */
async function orderTokenForRequest(requestToken: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data: request, error } = await admin
    .from("order_requests")
    .select("order_id, lab_id")
    .eq("track_token", requestToken)
    .eq("status", "accepted")
    .maybeSingle();
  if (error || !request?.order_id) return null;
  const { data: order } = await admin
    .from("orders")
    .select("track_token")
    .eq("id", request.order_id)
    .eq("lab_id", request.lab_id)
    .maybeSingle();
  const token = (order as { track_token?: unknown } | null)?.track_token;
  return isOrderTrackToken(token) ? token : null;
}

/** رابط الطلب (توافق): تحويل لمتابعة الأوردر لو نزل، وإلا حالة "طلبك اتسجل" أو شاشة لطيفة. */
export const resolveRequestTrackToken = cache(async (token: string, slug: string | null = null): Promise<RequestTrackResolution> => {
  const lookup = await loadRequestTracking(token);
  const orderToken = lookup.kind === "ok" && lookup.data.state === "converted" ? await orderTokenForRequest(token) : null;
  return resolveRequestTrack(lookup, orderToken, slug);
});

/**
 * الأوردر ده نزل من صفحة المعمل العامة؟ اللي معاه التوكن ممكن مايكونش الدكتور نفسه (أي حد يعرف موبايله يقدر يبعت طلب
 * باسمه)، فمتابعته ما تحوّلش لبوابة الدكتور ولا تشترك في إشعاراته. لو مش متأكدين (مفيش مفتاح أو خطأ) بنعتبره من الصفحة.
 */
export const isLabPageOrderToken = cache(async (orderToken: string): Promise<boolean> => {
  if (!isOrderTrackToken(orderToken) || !hasAdminKey()) return true;
  const admin = createAdminClient();
  const { data: order, error } = await admin.from("orders").select("id").eq("track_token", orderToken).maybeSingle();
  if (error) return true;
  if (!order) return false;
  const { data: requests, error: requestError } = await admin.from("order_requests").select("id").eq("order_id", order.id).limit(1);
  if (requestError) return true;
  return (requests ?? []).length > 0;
});

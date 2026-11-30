// متابعة طلب الدكتور من صفحة المعمل. الطلب بينزل أوردر وقت الإرسال، فرقم واحد بس بيظهر (رقم الطلب A-123)
// ومتابعة واحدة بس (/track/[order_token]). رابط الطلب (/track/r/[token] أو /l/[slug]/track/[token]) بقى توافق بس:
// بيحوّل لمتابعة الأوردر، أو بيعرض "طلبك اتسجل" لو لسه ما نزلش أوردر. الرقم المرجعي (ref_code) بيفضل في الداتابيز ومابيظهرش أبدًا.
// الملف ده بيشتغل في المتصفح والسيرفر (من غير أي استيراد سيرفر).

import { isThemeKey, logoUrlFor, type ThemeKey } from "@/lib/lab-page";
import { orderCode } from "@/lib/types";

// ============ التوكن والروابط ============

/** 64 حرف hex صغير (نفس قيد order_requests_track_token_format). مش الرقم المرجعي أبدًا. */
export const REQUEST_TRACK_TOKEN = /^[a-f0-9]{64}$/;

export function isRequestTrackToken(value: unknown): value is string {
  return typeof value === "string" && REQUEST_TRACK_TOKEN.test(value);
}

export function requestTrackPath(token: string): string {
  return `/track/r/${token}`;
}

export function requestTrackUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}${requestTrackPath(token)}`;
}

/** متابعة الطلب جوه رابط صفحة المعمل بدل صفحة tracking العامة. */
export function labRequestTrackPath(slug: string, token: string): string {
  return `/l/${encodeURIComponent(slug)}/track/${token}`;
}

export function labRequestTrackUrl(origin: string, slug: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}${labRequestTrackPath(slug, token)}`;
}

/** متابعة الأوردر: نفس صفحة /track/[token] اللي المعمل بيبعتها للدكتور (التوكن من orders.track_token). */
export const ORDER_TRACK_TOKEN = /^[A-Za-z0-9]{32,128}$/;

export function isOrderTrackToken(value: unknown): value is string {
  return typeof value === "string" && ORDER_TRACK_TOKEN.test(value);
}

export function orderTrackPath(token: string): string {
  return `/track/${token}`;
}

export function orderTrackUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}${orderTrackPath(token)}`;
}

/** لينك المتابعة بعد الإرسال: الأوردر لو نزل، وإلا رابط الطلب (بيحوّل للأوردر أول ما المعمل يأكده). */
export function submitTrackLink(
  origin: string,
  slug: string,
  input: { requestToken: string | null | undefined; orderToken: string | null | undefined },
): { url: string; path: string; pending: boolean } | null {
  const base = origin.replace(/\/+$/, "");
  if (isOrderTrackToken(input.orderToken)) {
    const path = orderTrackPath(input.orderToken);
    return { url: `${base}${path}`, path, pending: false };
  }
  if (isRequestTrackToken(input.requestToken)) {
    const path = labRequestTrackPath(slug, input.requestToken);
    return { url: `${base}${path}`, path, pending: true };
  }
  return null;
}

// ============ رقم الطلب ============

/** نفس الكلمة اللي في /orders وصفحات الدكتور ومتابعة الأوردر */
export const ORDER_NUMBER_LABEL = "رقم الطلب";

export function orderNumberText(number: unknown): string | null {
  return typeof number === "number" && Number.isInteger(number) && number > 0 ? orderCode(number) : null;
}

/** رسالة الدكتور لنفسه (أو لأي حد) فيها لينك المتابعة */
export function trackShareText(input: { labName: string; orderNumber: number | null; url: string }): string {
  const code = orderNumberText(input.orderNumber);
  return `طلبي عند ${input.labName}${code ? ` (${ORDER_NUMBER_LABEL} ${code})` : ""}. أتابعه من هنا: ${input.url}`;
}

/** رسالة الدكتور للمعمل على واتساب بعد الإرسال */
export function labContactText(input: { doctorName: string; labName: string; orderNumber: number | null }): string {
  const name = input.doctorName.trim().replace(/^د\.?\s*/, "");
  const code = orderNumberText(input.orderNumber);
  return `السلام عليكم، ${name ? `أنا د. ${name}، ` : ""}بعت طلب من صفحة ${input.labName}${code ? ` و${ORDER_NUMBER_LABEL} ${code}` : ""}`;
}

// ============ رابط الطلب (توافق) ============

// pending = لسه ما نزلش أوردر (حد الباقة / الحد اليومي / مشكلة) والمعمل هيأكده من «طلبات محتاجة مراجعة»،
// converted = نزل أوردر (بيتحوّل لمتابعته)، closed = اتقفل من غير أوردر (المعمل تجاهله، انتهى، أو الأوردر اتمسح).
export type RequestTrackState = "pending" | "converted" | "closed";

export type RequestTrackLab = {
  name: string;
  theme: ThemeKey;
  logoUrl: string | null;
  whatsapp: string | null;
  phone: string | null;
  /** موجود بس لو صفحة المعمل منشورة (لينك "ابعت طلب تاني") */
  slug: string | null;
};

export type RequestTrackInfo = { state: RequestTrackState; lab: RequestTrackLab };

export type TrackingLookup = { kind: "ok"; data: RequestTrackInfo } | { kind: "not_found" } | { kind: "rate_limited" };
export type TrackingResult = TrackingLookup | { kind: "error" };

export function requestStateFrom(requestStatus: unknown, hasOrder: boolean): RequestTrackState | null {
  if (requestStatus === "accepted") return hasOrder ? "converted" : "closed";
  if (requestStatus === "pending_review") return "pending";
  if (requestStatus === "rejected" || requestStatus === "expired") return "closed";
  return null;
}

export type RequestTrackResolution =
  | { kind: "redirect"; path: string }
  | { kind: "pending"; lab: RequestTrackLab }
  | { kind: "closed"; lab: RequestTrackLab }
  | { kind: "unavailable"; reason: "not_found" | "rate_limited" | "error" };

/**
 * رابط الطلب القديم بيروح فين: نزل أوردر = تحويل لمتابعة الأوردر، لسه = "طلبك اتسجل"، غير كده شاشة لطيفة.
 * slug (رابط /l/[slug]/track) لازم يطابق المعمل قبل ما نعرض اسمه.
 */
export function resolveRequestTrack(
  lookup: TrackingResult,
  orderToken: string | null,
  slug: string | null = null,
): RequestTrackResolution {
  if (lookup.kind !== "ok") return { kind: "unavailable", reason: lookup.kind };
  const { state, lab } = lookup.data;
  if (state === "converted") {
    return isOrderTrackToken(orderToken) ? { kind: "redirect", path: orderTrackPath(orderToken) } : { kind: "unavailable", reason: "error" };
  }
  if (slug !== null && lab.slug !== slug) return { kind: "unavailable", reason: "not_found" };
  return { kind: state, lab };
}

function text(value: unknown, max: number): string | null {
  const result = typeof value === "string" ? value.trim().slice(0, max) : "";
  return result || null;
}

function strings(value: unknown, max: number): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "").slice(0, max)
    : [];
}

/**
 * رد get_request_tracking → الحالة وهوية المعمل بس. مفيش رقم مرجعي ولا بيانات دكتور أو مريض أو أوردر:
 * لو نزل أوردر الصفحة بتحوّل لمتابعته، فمفيش داعي نقرا أي حاجة تانية.
 */
export function parseRequestTracking(value: unknown, supabaseUrl?: string): TrackingLookup {
  if (!value || typeof value !== "object") return { kind: "not_found" };
  const raw = value as Record<string, unknown>;
  if (raw.error === "rate_limited") return { kind: "rate_limited" };
  if (typeof raw.created_at !== "string") return { kind: "not_found" };
  const hasOrder = Boolean(raw.order && typeof raw.order === "object" && Number((raw.order as Record<string, unknown>).number) > 0);
  const state = requestStateFrom(raw.status, hasOrder);
  if (!state) return { kind: "not_found" };
  const lab = raw.lab && typeof raw.lab === "object" ? (raw.lab as Record<string, unknown>) : {};
  return {
    kind: "ok",
    data: {
      state,
      lab: {
        name: text(lab.name, 120) ?? "المعمل",
        theme: isThemeKey(lab.theme) ? lab.theme : "teal",
        logoUrl: logoUrlFor(typeof lab.logo_path === "string" ? lab.logo_path : null, supabaseUrl),
        whatsapp: text(lab.whatsapp, 20),
        phone: text(lab.phone, 20),
        slug: text(lab.slug, 40),
      },
    },
  };
}

// ============ "طلباتي" على جهاز الدكتور ============

export const MY_REQUESTS_MAX = 10;

export function myRequestsKey(slug: string): string {
  return `dentkit-lp-requests:${slug}`;
}

/** token = توكن رابط الطلب، orderToken/orderNumber = الأوردر لو نزل وقت الإرسال (الإدخالات القديمة مفيهاش، ورابطها بيحوّل). */
export type SavedRequest = {
  token: string;
  orderToken: string | null;
  orderNumber: number | null;
  at: string;
  services: string[];
};

/** لينك "تابع" في «طلباتي»: متابعة الأوردر على طول، أو رابط الطلب اللي بيحوّل لها لما ينزل أوردر */
export function savedRequestHref(slug: string, item: Pick<SavedRequest, "token" | "orderToken">): string {
  return item.orderToken ? orderTrackPath(item.orderToken) : labRequestTrackPath(slug, item.token);
}

export function parseSavedRequests(raw: string | null): SavedRequest[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return [];
    return value
      .flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const entry = item as Record<string, unknown>;
        if (!isRequestTrackToken(entry.token) || typeof entry.at !== "string") return [];
        // الرقم المرجعي القديم (ref) لو موجود في إدخالات قديمة بيتشال ومابيظهرش
        return [{
          token: entry.token,
          orderToken: isOrderTrackToken(entry.orderToken) ? entry.orderToken : null,
          orderNumber: orderNumberText(entry.orderNumber) ? (entry.orderNumber as number) : null,
          at: entry.at,
          services: strings(entry.services, 10).map((service) => service.slice(0, 60)),
        }];
      })
      .slice(0, MY_REQUESTS_MAX);
  } catch {
    return [];
  }
}

/** الأحدث الأول، من غير تكرار، وبحد أقصى */
export function addSavedRequest(list: readonly SavedRequest[], item: SavedRequest): SavedRequest[] {
  if (!isRequestTrackToken(item.token)) return [...list];
  return [item, ...list.filter((entry) => entry.token !== item.token)].slice(0, MY_REQUESTS_MAX);
}

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { accessFrom, type LabAccess } from "@/lib/plan-access";
import { getAppUrl } from "@/lib/origin";
import { loadDoctorBalances } from "@/lib/balances";
import { CLAIM_METHODS, type ClaimMethod } from "@/lib/domain/payment-claims";
import { hasFeature } from "@/lib/plans";
import { isLabSuspended } from "@/lib/lab-status";

const TOKEN = /^[A-Za-z0-9]{32,128}$/;

export type DoctorPayMethod = { kind: ClaimMethod; handle: string; accountName: string | null };

export type DoctorLink = {
  token: string;
  doctorId: string;
  labId: string;
  doctorName: string;
  clinic: string | null;
  doctorNumber: number | null;
  labName: string;
  labPhone: string | null;
  /** طرق الدفع اللي المعمل مفعّلها. فاضية لو باقة المعمل مش فيها تحصيل الدفع */
  paymentMethods: DoctorPayMethod[];
  /** تعليمات المعمل العامة للدفع (050)، بتظهر فوق أزرار الدفع. null لو مفيش. */
  paymentInstructions: string | null;
  /** باقة المعمل الفعلية. استخدم hasFeature(doctor.access, ...) */
  access: LabAccess;
};

export type DoctorOrderRow = {
  id: string;
  number: number;
  patient_name: string;
  procedure_code: string;
  status: string;
  due_date: string;
  delivered_on: string | null;
  cancelled_at: string | null;
  confirmed_at: string | null;
  cancel_reason: string | null;
};

export const resolveDoctorLink = cache(async (token: string): Promise<DoctorLink | null> => {
  if (!TOKEN.test(token) || !hasAdminKey()) return null;
  const admin = createAdminClient();
  const { data: doctor } = await admin
    .from("doctors")
    .select("id, lab_id, name, clinic, number")
    .eq("portal_token", token)
    .maybeSingle();
  if (!doctor) return null;

  const [labResult, planResult, methodsResult, suspended, instructionsResult] = await Promise.all([
    admin.from("labs").select("name, phone").eq("id", doctor.lab_id).maybeSingle(),
    admin.from("labs").select("plan, plan_expires_at").eq("id", doctor.lab_id).maybeSingle(),
    admin
      .from("lab_payment_methods")
      .select("kind, handle, account_name")
      .eq("lab_id", doctor.lab_id)
      .eq("is_active", true),
    isLabSuspended(admin, doctor.lab_id),
    // لوحدها: لو 050 لسه ما اتطبقتش الاستعلام بيفشل لوحده من غير ما يوقّع بيانات المعمل
    admin.from("labs").select("payment_instructions").eq("id", doctor.lab_id).maybeSingle(),
  ]);
  // المعمل الموقوف: لينك الدكتور بيبقى مش شغّال لحد ما الإيقاف يتفك
  if (suspended) return null;
  // الترتيب ثابت (إنستاباي، فودافون كاش، تحويل بنكي، أخرى)، وأي نوع غير معروف بيتشال
  const access = accessFrom(planResult.data?.plan, planResult.data?.plan_expires_at);
  const canCollect = hasFeature(access, "payment_collection");
  const rows = methodsResult.error || !canCollect ? [] : (methodsResult.data ?? []);
  const paymentMethods: DoctorPayMethod[] = CLAIM_METHODS.flatMap((kind) => {
    const row = rows.find((method) => method.kind === kind);
    return row ? [{ kind, handle: String(row.handle), accountName: (row.account_name as string | null) ?? null }] : [];
  });
  return {
    token,
    doctorId: doctor.id,
    labId: doctor.lab_id,
    doctorName: doctor.name,
    clinic: doctor.clinic,
    doctorNumber: doctor.number,
    labName: labResult.data?.name ?? "",
    labPhone: labResult.data?.phone ?? null,
    paymentMethods,
    paymentInstructions: instructionsResult.error || !canCollect
      ? null
      : ((instructionsResult.data as { payment_instructions?: string | null } | null)?.payment_instructions?.trim() || null),
    access,
  };
});

export async function loadDoctorSummary(doctorId: string) {
  const admin = createAdminClient();
  // الرصيد من نفس الدالة اللي بتحسب لصاحب المعمل (كل الطلبات والدفعات بالترقيم)، والعدّادات من الطلبات الشغّالة بس
  const [balances, { data: active }] = await Promise.all([
    loadDoctorBalances(admin, { doctorIds: [doctorId] }),
    admin
      .from("orders")
      .select("status")
      .eq("doctor_id", doctorId)
      .neq("status", "delivered")
      .is("cancelled_at", null),
  ]);
  const list = active ?? [];
  return {
    balance: balances.get(doctorId)?.balance ?? 0,
    inProgress: list.filter((order) => order.status !== "ready").length,
    ready: list.filter((order) => order.status === "ready").length,
  };
}

export async function loadDoctorOrders(doctorId: string, search: string): Promise<DoctorOrderRow[]> {
  const admin = createAdminClient();
  let query = admin
    .from("orders")
    .select("id, number, patient_name, procedure_code, status, due_date, delivered_on, cancelled_at, confirmed_at, cancel_reason")
    .eq("doctor_id", doctorId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (search) query = query.ilike("patient_name", `%${search.replace(/[%_]/g, "")}%`);
  const { data, error } = await query;
  if (!error) return (data ?? []) as DoctorOrderRow[];

  let fallback = admin
    .from("orders")
    .select("id, number, patient_name, procedure_code, status, due_date, cancelled_at")
    .eq("doctor_id", doctorId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (search) fallback = fallback.ilike("patient_name", `%${search.replace(/[%_]/g, "")}%`);
  const second = await fallback;
  return (second.data ?? []).map((row) => ({
    ...row,
    delivered_on: null,
    confirmed_at: row.cancelled_at ?? "confirmed",
    cancel_reason: null,
  }));
}

export async function awaitingConfirmationIds(supabase: SupabaseClient, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { data, error } = await supabase.from("orders").select("id, confirmed_at").in("id", ids);
  if (error || !data) return new Set();
  return new Set(data.filter((row) => row.confirmed_at == null).map((row) => row.id as string));
}

export async function doctorPageUrl(
  supabase: SupabaseClient,
  doctorId: string,
  path = "",
): Promise<string | undefined> {
  const { data, error } = await supabase.from("doctors").select("portal_token").eq("id", doctorId).maybeSingle();
  const token = (data as { portal_token?: string } | null)?.portal_token;
  if (error || !token) return undefined;
  const origin = await getAppUrl();
  return `${origin}/d/${token}${path}`;
}

// لينك الدكتور اللي بيتحط جوه رسالة واتساب بيبعتها السيرفر. بيقرا بصلاحية السيرفر عشان فعل الفني
// (تسجيل طلب أو "جاهز") يفضل يبعت اللينك من غير ما الفني نفسه يشوف الـ token. ما بيرجعش للمتصفح.
export async function doctorMessageUrl(labId: string, doctorId: string, path = ""): Promise<string | undefined> {
  if (!hasAdminKey()) return undefined;
  const { data } = await createAdminClient()
    .from("doctors")
    .select("portal_token")
    .eq("id", doctorId)
    .eq("lab_id", labId)
    .maybeSingle();
  const token = (data as { portal_token?: string } | null)?.portal_token;
  if (!token) return undefined;
  const origin = await getAppUrl();
  return `${origin}/d/${token}${path}`;
}

export async function resolveTrackTarget(trackToken: string): Promise<{ portalToken: string; orderId: string } | null> {
  if (!TOKEN.test(trackToken) || !hasAdminKey()) return null;
  const admin = createAdminClient();
  const { data: order } = await admin.from("orders").select("id, doctor_id").eq("track_token", trackToken).maybeSingle();
  if (!order?.doctor_id) return null;
  const { data: doctor } = await admin.from("doctors").select("id, portal_token").eq("id", order.doctor_id).maybeSingle();
  if (!doctor) return null;
  let portalToken = doctor.portal_token as string | null;
  if (!portalToken) {
    const { randomBytes } = await import("node:crypto");
    portalToken = randomBytes(32).toString("hex");
    const saved = await admin.from("doctors").update({ portal_token: portalToken }).eq("id", doctor.id);
    if (saved.error) return null;
  }
  return { portalToken, orderId: order.id };
}

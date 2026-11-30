// بناء مدخلات الإشعارات للأحداث الموجودة في التطبيق (Phase 4). دوال صافية من غير داتابيز ولا شبكة، عشان تتختبر.
// القواعد: مفاتيح منع التكرار ثابتة لكل حدث، وإشعارات المالك بس (نوعها owner-only) ما بتروحش لفني، ومفيش أسعار ولا تليفونات للفني.
import { orderCode } from "@/lib/types";
import { STATUS_LABELS, type OrderStatus, type Role } from "@/lib/domain/status";
import { ordersLimitState } from "@/lib/plans";
import { clip } from "@/lib/notify-templates";
import type { NotifyInput } from "@/lib/notify-core";
import type { PushPayload } from "@/lib/push";

const minuteOf = (at: Date) => at.toISOString().slice(0, 16);

/** طلب جديد من الدكتور عن طريق لينكه: المالك والفنيين (القالب بيشيل أي سعر أو تليفون من نسخة الفني). */
export function newOrderNotify(input: {
  labId: string;
  orderId: string;
  doctorName: string;
  patientName: string;
  caseType: string;
}): NotifyInput {
  return {
    labId: input.labId,
    kind: "new_order",
    params: {
      orderId: input.orderId,
      doctorName: input.doctorName,
      patientName: input.patientName,
      caseType: input.caseType,
    },
    refId: input.orderId,
    // الدكتور هو اللي عمل الطلب، مفيش مستخدم من الطاقم نستثنيه
    actorUserId: null,
    dedupeKey: `new_order:${input.orderId}`,
  };
}

/**
 * الفني غيّر حالة طلب: للمالك بس، ومن غير أي سعر. لو اللي غيّر هو المالك مفيش إشعار (بيرجّع null).
 * المفتاح فيه الطلب والحالة والدقيقة، فالضغطة المزدوجة ما بتعملش إشعارين.
 */
export function techStatusNotify(input: {
  labId: string;
  orderId: string;
  orderNumber: number;
  techName: string;
  patientName: string | null;
  status: OrderStatus;
  actorRole: Role;
  actorUserId: string;
  at: Date;
}): NotifyInput | null {
  if (input.actorRole !== "technician") return null;
  const tech = clip(input.techName, 40) || "الفني";
  const code = orderCode(input.orderNumber);
  const label = STATUS_LABELS[input.status];
  const patient = clip(input.patientName, 40);
  return {
    labId: input.labId,
    kind: "tech_status",
    params: { orderId: input.orderId, techName: tech, statusLabel: label, patientName: patient },
    title: `حالة طلب ${code} اتغيّرت`,
    body: [`الفني ${tech} حوّل طلب ${code} لـ ${label}`, patient ? `المريض: ${patient}` : ""].filter(Boolean).join(" · "),
    refId: input.orderId,
    actorUserId: input.actorUserId,
    dedupeKey: `tech_status:${input.orderId}:${input.status}:${minuteOf(input.at)}`,
  };
}

/**
 * المالك سند طلب لفني: للفني ده بس، ومن غير أسعار ولا تليفونات. لو المسند ليه هو نفسه اللي سند (مالك) مفيش إشعار.
 * المفتاح فيه الطلب والفني وفترة 10 دقايق: الضغطة المزدوجة ما بتعملش إشعارين، وإسناد جديد بعد كده بيوصل.
 */
export function orderAssignedNotify(input: {
  labId: string;
  orderId: string;
  assigneeId: string;
  assignerId: string;
  patientName: string | null;
  doctorName: string | null;
  at: Date;
}): NotifyInput | null {
  if (!input.assigneeId || input.assigneeId === input.assignerId) return null;
  const bucket = Math.floor(input.at.getTime() / 600_000);
  return {
    labId: input.labId,
    kind: "order_assigned",
    params: {
      orderId: input.orderId,
      patientName: clip(input.patientName, 40),
      doctorName: clip(input.doctorName, 40),
    },
    refId: input.orderId,
    recipients: [input.assigneeId],
    actorUserId: input.assignerId,
    dedupeKey: `order_assigned:${input.orderId}:${input.assigneeId}:${bucket}`,
  };
}

/** الدكتور بعت إيصال تحويل: للمالك بس (والمبلغ مسموح في نسخته). */
export function paymentTransferNotify(input: {
  labId: string;
  claimId: string;
  doctorName: string;
  amount: number;
}): NotifyInput {
  return {
    labId: input.labId,
    kind: "payment_transfer",
    params: { transferId: input.claimId, doctorName: input.doctorName, amount: input.amount },
    refId: input.claimId,
    actorUserId: null,
    dedupeKey: `payment_transfer:${input.claimId}`,
  };
}

/** رد على الدكتور بعد ما المالك يأكّد الإيصال أو يرفضه (push للدكتور عن طريق sendDoctorPush). */
export function doctorClaimPush(input: {
  result: "confirmed" | "rejected";
  labName: string;
  portalToken: string;
  claimId: string;
  reason?: string | null;
}): PushPayload {
  const lab = clip(input.labName, 30);
  const prefix = lab ? `${lab} · ` : "";
  const reason = clip(input.reason, 100);
  const confirmed = input.result === "confirmed";
  return {
    title: clip(`${prefix}${confirmed ? "تم تأكيد تحويلك" : "تم رفض الإيصال"}`, 60),
    body: confirmed ? "اتسجّلت الدفعة في حسابك. شكرًا ليك." : reason ? `السبب: ${reason}` : "راجع المعمل لو محتاج توضيح.",
    url: `/d/${input.portalToken}/account`,
    tag: `claim-${input.claimId}`,
    action: "افتح حسابي",
  };
}

export type LimitLevel = "warn" | "full";
export type LimitKey = "orders" | "users";

const LIMIT_RESOURCE: Record<LimitKey, string> = { orders: "الطلبات", users: "المستخدمين" };

/** مستوى استهلاك حد الطلبات: warn عند 80% (ORDERS_WARN_RATIO نفسها بتاعة البانر)، full عند الحد. null لو لسه بعيد أو من غير حد. */
export function ordersUsageLevel(used: number, limit: number | null): LimitLevel | null {
  const state = ordersLimitState(used, limit);
  return state === "warn" || state === "full" ? state : null;
}

/**
 * حد الباقة قرّب أو خلص: للمالك بس. المفتاح فيه الحد والمستوى والفترة (دورة الطلبات أو الشهر)،
 * فالإشعار بيتبعت مرة واحدة بس لكل مستوى في الفترة مهما اتكرر الطلب.
 */
export function planLimitNotify(input: {
  labId: string;
  limitKey: LimitKey;
  level: LimitLevel;
  used: number;
  limit: number;
  /** معرّف الفترة: بداية دورة الطلبات (yyyy-mm-dd) أو الشهر (yyyymm) */
  period: string;
}): NotifyInput {
  const limit = Math.max(1, Math.round(input.limit));
  const used = input.level === "full" ? Math.max(input.used, limit) : Math.max(0, Math.round(input.used));
  const percent = input.level === "full" ? 100 : Math.min(99, Math.round((used / limit) * 100));
  return {
    labId: input.labId,
    kind: "plan_limit",
    params: { resource: LIMIT_RESOURCE[input.limitKey], used, limit, percent },
    // حدث بتاع الباقة مش بتاع مستخدم: المالك بيستلمه حتى لو هو اللي ضغط
    actorUserId: null,
    dedupeKey: `plan_limit:${input.limitKey}:${input.level}:${input.period}`,
  };
}

/** كلمة مرور المستخدم اتغيّرت: تنبيه أمان للمستخدم نفسه (حتى لو هو اللي غيّرها). مفيش أي محتوى للباسورد. */
export function passwordChangedNotify(input: {
  labId: string;
  userId: string;
  /** اسم اللي غيّرها لو مش المستخدم نفسه (المالك) */
  actorName?: string | null;
  at: Date;
}): NotifyInput {
  const by = clip(input.actorName, 40);
  return {
    labId: input.labId,
    kind: "password_changed",
    params: by ? { actorName: by } : {},
    recipients: [input.userId],
    includeActor: true,
    refId: input.userId,
    dedupeKey: `password_changed:${input.userId}:${minuteOf(input.at)}`,
  };
}

/** الأدمن وقّف المعمل: للمالك بس، وبيتبعت حتى والمعمل موقوف. المفتاح فيه وقت الإيقاف. */
export function labSuspendedNotify(input: { labId: string; suspendedAt: string }): NotifyInput {
  return {
    labId: input.labId,
    kind: "lab_suspended",
    refId: input.labId,
    dedupeKey: `lab_suspended:${input.labId}:${input.suspendedAt}`,
  };
}

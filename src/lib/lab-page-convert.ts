// تحويل طلب صفحة المعمل لأوردر حقيقي (من غير قبول أو رفض). المنطق هنا متوصّل بـ ports عشان يتختبر من غير داتابيز،
// والتنفيذ الحقيقي (service role) في lab-page-orders-server.ts.
//
// القواعد:
//  * idempotent: الطلب اللي ليه order_id بيرجّع نفس الأوردر. وفيه "حجز" قصير على الطلب عشان محاولتين في نفس اللحظة ما يعملوش أوردرين.
//  * أي حاجة تمنع التحويل (حد الباقة، الحد اليومي، مشكلة) = الطلب يفضل معلّق ومحدش بيضيع حاجة.
//  * الدكتور بيتعرف بموبايله جوه نفس المعمل بس. مفيش؟ بيتعمل دكتور جديد. وطلبين بنفس الرقم الجديد في نفس اللحظة بيوصلوا لنفس الدكتور.

import { isShade } from "@/lib/domain/catalog";
import { bridgePontics, normalizeTeeth } from "@/lib/domain/teeth";
import { getLimit, hasFeature, type PlanSubject } from "@/lib/plans";
import {
  MISSING_PATIENT_NAME,
  buildOrderNotes,
  dailyCapReached,
  failureMessage,
  matchDoctorsByPhone,
  orderDueDate,
  pickDoctor,
  raceWinner,
  resolveWorkType,
  type ConvertFailure,
  type DoctorCandidate,
  type LabPageRequestRow,
  type WorkTypeRow,
} from "@/lib/lab-page-orders";

export type NewOrderInput = {
  lab_id: string;
  doctor_id: string;
  patient_name: string;
  procedure_code: string;
  teeth: string[];
  pontics: string[];
  shade: string;
  kind: "normal";
  due_date: string;
  notes: string;
  source: "doctor";
  confirmed_at: string;
  created_by: string | null;
};

export type ConvertPorts = {
  loadRequest(id: string): Promise<LabPageRequestRow | null>;
  /** حجز الطلب (pending ومن غير أوردر ومش محجوز من أقل من دقيقتين). false = حد تاني شغّال عليه */
  claim(id: string): Promise<boolean>;
  release(id: string): Promise<void>;
  labAccess(labId: string): Promise<PlanSubject>;
  ordersUsedThisCycle(labId: string): Promise<number>;
  convertedLast24h(labId: string): Promise<number>;
  listDoctors(labId: string): Promise<DoctorCandidate[]>;
  doctorOrderStats(labId: string, doctorIds: string[]): Promise<Map<string, { orders: number; last: string | null }>>;
  createDoctor(labId: string, doctor: { name: string; phone: string; clinic: string | null }): Promise<string>;
  deleteDoctor(labId: string, doctorId: string): Promise<void>;
  listWorkTypes(labId: string): Promise<WorkTypeRow[]>;
  ensureUnspecifiedWorkType(labId: string): Promise<string>;
  insertOrder(order: NewOrderInput, actorId: string | null): Promise<{ id: string; number: number | null }>;
  /** بيربط الطلب بالأوردر (pending → accepted). false لو الطلب اتربط أو اتعالج قبل كده */
  linkRequest(requestId: string, orderId: string, actorId: string | null): Promise<boolean>;
  deleteOrder(orderId: string): Promise<void>;
  orderNumber(orderId: string): Promise<number | null>;
  today(): string;
  now(): string;
};

export type ConvertOk = {
  ok: true;
  /** الطلب كان اتحوّل قبل كده (إعادة محاولة) */
  already: boolean;
  requestId: string;
  labId: string;
  orderId: string;
  orderNumber: number | null;
  doctorId: string | null;
  doctorCreated: boolean;
  workTypeMatched: boolean;
  request: LabPageRequestRow;
};

export type ConvertFail = { ok: false; reason: ConvertFailure; message: string; request: LabPageRequestRow | null };

export type ConvertResult = ConvertOk | ConvertFail;

export type ConvertOptions = {
  /** الحد اليومي بيتطبق على التحويل الأوتوماتيك بس، مش لما المالك يضغط «حوّله لطلب» */
  enforceDailyCap: boolean;
  actorId?: string | null;
};

class DoctorFailure extends Error {}

function fail(reason: ConvertFailure, request: LabPageRequestRow | null, limit?: number | null): ConvertFail {
  return { ok: false, reason, message: failureMessage(reason, { limit }), request };
}

async function resolveDoctor(
  ports: ConvertPorts,
  request: LabPageRequestRow,
): Promise<{ id: string; created: boolean }> {
  const labId = request.lab_id;
  let matches = matchDoctorsByPhone(request.doctor_phone, await ports.listDoctors(labId), labId);
  if (matches.length > 1) {
    const stats = await ports.doctorOrderStats(labId, matches.map((doctor) => doctor.id));
    matches = matches.map((doctor) => ({
      ...doctor,
      orders: stats.get(doctor.id)?.orders ?? 0,
      last_order_at: stats.get(doctor.id)?.last ?? null,
    }));
  }
  const existing = pickDoctor(matches, request.doctor_name);
  if (existing) return { id: existing.id, created: false };

  let createdId: string;
  try {
    createdId = await ports.createDoctor(labId, {
      name: request.doctor_name.trim(),
      phone: request.doctor_phone,
      clinic: request.clinic_name?.trim() || null,
    });
  } catch (error) {
    throw new DoctorFailure(error instanceof Error ? error.message : String(error));
  }

  // طلب تاني بنفس الرقم ممكن يكون عمل نفس الدكتور في نفس اللحظة: الاتنين بيختاروا الأقدم والتاني بيتمسح
  const after = matchDoctorsByPhone(request.doctor_phone, await ports.listDoctors(labId), labId);
  const winner = raceWinner(after);
  if (winner && winner.id !== createdId) {
    try {
      await ports.deleteDoctor(labId, createdId);
    } catch {
      // الدكتور الزيادة مالوش طلبات؛ المالك يقدر يمسحه بعدين
    }
    return { id: winner.id, created: false };
  }
  return { id: createdId, created: true };
}

async function alreadyConverted(ports: ConvertPorts, request: LabPageRequestRow): Promise<ConvertOk> {
  return {
    ok: true,
    already: true,
    requestId: request.id,
    labId: request.lab_id,
    orderId: request.order_id as string,
    orderNumber: await ports.orderNumber(request.order_id as string),
    doctorId: null,
    doctorCreated: false,
    workTypeMatched: true,
    request,
  };
}

export async function convertRequest(requestId: string, ports: ConvertPorts, options: ConvertOptions): Promise<ConvertResult> {
  const request = await ports.loadRequest(requestId);
  if (!request) return fail("not_found", null);
  if (request.order_id) return alreadyConverted(ports, request);
  if (request.status !== "pending_review") return fail("not_pending", request);

  const access = await ports.labAccess(request.lab_id);
  if (!hasFeature(access, "lab_public_page")) return fail("feature_off", request);

  const teeth = normalizeTeeth(request.teeth ?? []);
  if (teeth.length === 0) return fail("teeth_missing", request);

  if (options.enforceDailyCap && dailyCapReached(await ports.convertedLast24h(request.lab_id))) {
    return fail("daily_cap", request);
  }

  const limit = getLimit(access, "orders_per_month");
  if (limit !== null && (await ports.ordersUsedThisCycle(request.lab_id)) >= limit) {
    return fail("plan_limit", request, limit);
  }

  if (!(await ports.claim(request.id))) {
    const fresh = await ports.loadRequest(requestId);
    if (fresh?.order_id) return alreadyConverted(ports, fresh);
    return fail("busy", fresh ?? request);
  }

  const actorId = options.actorId ?? null;
  try {
    const doctor = await resolveDoctor(ports, request);

    const workType = resolveWorkType(request.services ?? [], await ports.listWorkTypes(request.lab_id));
    const procedureCode = workType.code ?? (await ports.ensureUnspecifiedWorkType(request.lab_id));

    const today = ports.today();
    const due = orderDueDate(request.due_date, today);
    const order = await ports.insertOrder(
      {
        lab_id: request.lab_id,
        doctor_id: doctor.id,
        patient_name: request.patient_name?.trim() || MISSING_PATIENT_NAME,
        procedure_code: procedureCode,
        teeth,
        pontics: bridgePontics(teeth),
        shade: request.shade && isShade(request.shade) ? request.shade : "غير محدد",
        kind: "normal",
        due_date: due.date,
        notes: buildOrderNotes(request, { dueDefaulted: due.defaulted, workTypeMatched: workType.matched }),
        source: "doctor",
        confirmed_at: ports.now(),
        created_by: actorId,
      },
      actorId,
    );

    if (!(await ports.linkRequest(request.id, order.id, actorId))) {
      // حد تاني ربط الطلب في نفس اللحظة: الأوردر بتاعنا زيادة
      await ports.deleteOrder(order.id);
      const fresh = await ports.loadRequest(requestId);
      if (fresh?.order_id) return alreadyConverted(ports, fresh);
      await ports.release(request.id);
      return fail("error", fresh ?? request);
    }

    return {
      ok: true,
      already: false,
      requestId: request.id,
      labId: request.lab_id,
      orderId: order.id,
      orderNumber: order.number,
      doctorId: doctor.id,
      doctorCreated: doctor.created,
      workTypeMatched: workType.matched,
      request,
    };
  } catch (error) {
    await ports.release(request.id).catch(() => undefined);
    console.error("[lab-page-convert]", error instanceof Error ? error.message : error);
    return fail(error instanceof DoctorFailure ? "doctor_failed" : "error", request);
  }
}

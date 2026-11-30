import { describe, expect, it, vi } from "vitest";
import { convertRequest, type ConvertPorts, type NewOrderInput } from "./lab-page-convert";
import type { DoctorCandidate, LabPageRequestRow, WorkTypeRow } from "./lab-page-orders";

const LAB = "lab-1";

function requestRow(over: Partial<LabPageRequestRow> = {}): LabPageRequestRow {
  return {
    id: "req-1",
    lab_id: LAB,
    status: "pending_review",
    ref_code: "123456",
    doctor_name: "د. أحمد",
    doctor_phone: "01012345678",
    clinic_name: null,
    patient_name: "منى",
    patient_age: null,
    services: ["زيركون"],
    teeth: ["11", "21"],
    shade: "A2",
    due_date: null,
    notes: null,
    answers: null,
    order_id: null,
    created_at: "2026-11-30T10:00:00Z",
    ...over,
  };
}

type World = {
  request: LabPageRequestRow | null;
  plan?: "trial" | "basic" | "pro";
  used?: number;
  last24h?: number;
  doctors?: DoctorCandidate[];
  workTypes?: WorkTypeRow[];
  claim?: boolean;
  createDoctorFails?: boolean;
  insertFails?: boolean;
  linkResult?: boolean;
  /** دكتور اتضاف في نفس اللحظة من طلب تاني (بيظهر بعد الإضافة) */
  racingDoctor?: DoctorCandidate;
};

function fake(world: World) {
  let request = world.request;
  const doctors = [...(world.doctors ?? [])];
  const orders: NewOrderInput[] = [];
  const deletedDoctors: string[] = [];
  const deletedOrders: string[] = [];
  let released = 0;
  let nextDoctor = 0;
  const ports: ConvertPorts = {
    loadRequest: vi.fn(async () => (request ? { ...request } : null)),
    claim: vi.fn(async () => world.claim ?? true),
    release: vi.fn(async () => {
      released += 1;
    }),
    labAccess: vi.fn(async () => ({ plan: world.plan ?? "basic" })),
    ordersUsedThisCycle: vi.fn(async () => world.used ?? 0),
    convertedLast24h: vi.fn(async () => world.last24h ?? 0),
    listDoctors: vi.fn(async () => [...doctors]),
    doctorOrderStats: vi.fn(async () => new Map()),
    createDoctor: vi.fn(async (_lab: string, input: { name: string; phone: string }) => {
      if (world.createDoctorFails) throw new Error("boom");
      nextDoctor += 1;
      const id = `new-doctor-${nextDoctor}`;
      doctors.push({ id, lab_id: LAB, name: input.name, phone: input.phone, created_at: "2026-11-30T10:00:05Z" });
      if (world.racingDoctor) doctors.push(world.racingDoctor);
      return id;
    }),
    deleteDoctor: vi.fn(async (_lab: string, id: string) => {
      deletedDoctors.push(id);
    }),
    listWorkTypes: vi.fn(async () => world.workTypes ?? [{ code: "zircon", name: "زيركون", is_active: true }]),
    ensureUnspecifiedWorkType: vi.fn(async () => "lab_page_unspecified"),
    insertOrder: vi.fn(async (order: NewOrderInput) => {
      if (world.insertFails) throw new Error("db down");
      orders.push(order);
      return { id: `order-${orders.length}`, number: 100 + orders.length };
    }),
    linkRequest: vi.fn(async (_id: string, orderId: string) => {
      if (world.linkResult === false) return false;
      if (request) request = { ...request, status: "accepted", order_id: orderId };
      return true;
    }),
    deleteOrder: vi.fn(async (id: string) => {
      deletedOrders.push(id);
    }),
    orderNumber: vi.fn(async () => 101),
    today: () => "2026-11-30",
    now: () => "2026-11-30T10:00:06Z",
  };
  return {
    ports,
    orders,
    doctors,
    deletedDoctors,
    deletedOrders,
    get released() {
      return released;
    },
  };
}

const AUTO = { enforceDailyCap: true };

describe("تحويل طلب صفحة المعمل لأوردر", () => {
  it("دكتور موجود بنفس الرقم (+20): الأوردر بيتعمل عليه بالبيانات كلها", async () => {
    const world = fake({ request: requestRow({ due_date: "2026-12-10", notes: "فاتح" }), doctors: [{ id: "doc-1", lab_id: LAB, name: "أحمد", phone: "+201012345678", created_at: "2025-01-01" }] });
    const result = await convertRequest("req-1", world.ports, AUTO);
    expect(result).toMatchObject({ ok: true, already: false, orderId: "order-1", doctorId: "doc-1", doctorCreated: false, workTypeMatched: true });
    expect(world.orders[0]).toMatchObject({
      lab_id: LAB,
      doctor_id: "doc-1",
      patient_name: "منى",
      procedure_code: "zircon",
      teeth: ["11", "21"],
      shade: "A2",
      due_date: "2026-12-10",
      source: "doctor",
      kind: "normal",
    });
    expect(world.orders[0].notes).toContain("فاتح");
    expect(world.orders[0].notes).not.toContain("01012345678");
    expect(world.ports.createDoctor).not.toHaveBeenCalled();
  });

  it("مفيش دكتور بالرقم: بيتعمل دكتور جديد بالاسم والرقم", async () => {
    const world = fake({ request: requestRow(), doctors: [{ id: "x", lab_id: LAB, name: "سارة", phone: "01099999999", created_at: "2025-01-01" }] });
    const result = await convertRequest("req-1", world.ports, AUTO);
    expect(result).toMatchObject({ ok: true, doctorId: "new-doctor-1", doctorCreated: true });
    expect(world.ports.createDoctor).toHaveBeenCalledWith(LAB, { name: "د. أحمد", phone: "01012345678", clinic: null });
  });

  it("سباق: طلب تاني عمل نفس الدكتور قبلنا، فبنستخدم الأقدم ونمسح بتاعنا", async () => {
    const world = fake({
      request: requestRow(),
      racingDoctor: { id: "racer", lab_id: LAB, name: "د. أحمد", phone: "01012345678", created_at: "2026-11-30T10:00:04Z" },
    });
    const result = await convertRequest("req-1", world.ports, AUTO);
    expect(result).toMatchObject({ ok: true, doctorId: "racer", doctorCreated: false });
    expect(world.deletedDoctors).toEqual(["new-doctor-1"]);
  });

  it("الخدمة مش متطابقة ومفيش «أخرى»: النوع الاحتياطي بيتعمل والطلب بينزل برضه", async () => {
    const world = fake({ request: requestRow({ services: ["حاجة غريبة"] }), workTypes: [] });
    const result = await convertRequest("req-1", world.ports, AUTO);
    expect(result).toMatchObject({ ok: true, workTypeMatched: false });
    expect(world.orders[0].procedure_code).toBe("lab_page_unspecified");
    expect(world.orders[0].notes).toContain("غير محدد");
  });

  it("من غير اسم مريض ولا لون صحيح ولا ميعاد: قيم آمنة", async () => {
    const world = fake({ request: requestRow({ patient_name: null, shade: "<script>", due_date: null }) });
    await convertRequest("req-1", world.ports, AUTO);
    expect(world.orders[0]).toMatchObject({ patient_name: "غير مذكور", shade: "غير محدد", due_date: "2026-12-07" });
  });

  it("idempotent: الطلب اللي اتحوّل بيرجّع نفس الأوردر من غير أوردر جديد", async () => {
    const world = fake({ request: requestRow() });
    const first = await convertRequest("req-1", world.ports, AUTO);
    const second = await convertRequest("req-1", world.ports, { enforceDailyCap: false });
    expect(first.ok && second.ok && second.already && second.orderId === first.orderId).toBe(true);
    expect(world.orders).toHaveLength(1);
  });

  it("حد الباقة: ما فيش أوردر والطلب بيفضل معلّق برسالة ترقية", async () => {
    const world = fake({ request: requestRow(), plan: "basic", used: 40 });
    const result = await convertRequest("req-1", world.ports, AUTO);
    expect(result).toMatchObject({ ok: false, reason: "plan_limit" });
    expect(!result.ok && result.message).toContain("40");
    expect(world.orders).toHaveLength(0);
    expect(world.ports.claim).not.toHaveBeenCalled();
  });

  it("الباقة المفتوحة مالهاش حد طلبات", async () => {
    const world = fake({ request: requestRow(), plan: "pro", used: 100000 });
    expect((await convertRequest("req-1", world.ports, AUTO)).ok).toBe(true);
  });

  it("الميزة مقفولة في الباقة: ما بيتحوّلش", async () => {
    const world = fake({ request: requestRow(), plan: "trial" });
    expect(await convertRequest("req-1", world.ports, AUTO)).toMatchObject({ ok: false, reason: "feature_off" });
  });

  it("الحد اليومي: الأوتوماتيك بيقف، والمالك يقدر يحوّل بإيده", async () => {
    const auto = fake({ request: requestRow(), last24h: 40 });
    expect(await convertRequest("req-1", auto.ports, AUTO)).toMatchObject({ ok: false, reason: "daily_cap" });
    expect(auto.orders).toHaveLength(0);

    const manual = fake({ request: requestRow(), last24h: 40 });
    expect((await convertRequest("req-1", manual.ports, { enforceDailyCap: false })).ok).toBe(true);
  });

  it("مشكلة في الداتابيز: الحجز بيتفك والطلب بيفضل معلّق", async () => {
    const world = fake({ request: requestRow(), insertFails: true });
    const result = await convertRequest("req-1", world.ports, AUTO);
    expect(result).toMatchObject({ ok: false, reason: "error" });
    expect(world.released).toBe(1);
  });

  it("فشل إضافة الدكتور: سبب واضح والحجز بيتفك", async () => {
    const world = fake({ request: requestRow(), createDoctorFails: true });
    expect(await convertRequest("req-1", world.ports, AUTO)).toMatchObject({ ok: false, reason: "doctor_failed" });
    expect(world.released).toBe(1);
    expect(world.orders).toHaveLength(0);
  });

  it("محاولة تانية شغّالة في نفس اللحظة: busy من غير أوردر", async () => {
    const world = fake({ request: requestRow(), claim: false });
    expect(await convertRequest("req-1", world.ports, AUTO)).toMatchObject({ ok: false, reason: "busy" });
    expect(world.orders).toHaveLength(0);
  });

  it("حد ربط الطلب قبلنا: الأوردر الزيادة بيتمسح", async () => {
    const world = fake({ request: requestRow(), linkResult: false });
    const result = await convertRequest("req-1", world.ports, AUTO);
    expect(result.ok).toBe(false);
    expect(world.deletedOrders).toEqual(["order-1"]);
  });

  it("طلب من غير أسنان أو متشال أو مش موجود", async () => {
    expect(await convertRequest("req-1", fake({ request: requestRow({ teeth: [] }) }).ports, AUTO)).toMatchObject({ reason: "teeth_missing" });
    expect(await convertRequest("req-1", fake({ request: requestRow({ status: "rejected" }) }).ports, AUTO)).toMatchObject({ reason: "not_pending" });
    expect(await convertRequest("req-1", fake({ request: null }).ports, AUTO)).toMatchObject({ reason: "not_found" });
  });
});

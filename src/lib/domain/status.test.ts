import { describe, expect, it } from "vitest";
import {
  availableTargets,
  checkTransition,
  dueDateAfterConfirm,
  isLate,
  nextStatus,
} from "./status";

describe("checkTransition", () => {
  it("الفني يتقدم للأمام", () => {
    expect(checkTransition({ from: "receive", to: "design", cancelled: false, role: "technician" })).toEqual({ ok: true });
  });

  it("الفني يقدر يقفز لحالة لاحقة", () => {
    expect(checkTransition({ from: "receive", to: "ready", cancelled: false, role: "technician" })).toEqual({ ok: true });
  });

  it("الفني ما يرجعش لحالة أقدم", () => {
    const result = checkTransition({ from: "manufacture", to: "design", cancelled: false, role: "technician" });
    expect(result.ok).toBe(false);
  });

  it("صاحب المعمل يقدر يرجّع", () => {
    expect(checkTransition({ from: "manufacture", to: "design", cancelled: false, role: "owner" })).toEqual({ ok: true });
  });

  it("الطلب الملغي ما يتغيرش", () => {
    const result = checkTransition({ from: "receive", to: "design", cancelled: true, role: "owner" });
    expect(result.ok).toBe(false);
  });

  it("نفس الحالة مرفوضة", () => {
    const result = checkTransition({ from: "design", to: "design", cancelled: false, role: "owner" });
    expect(result.ok).toBe(false);
  });
});

describe("availableTargets", () => {
  it("الفني يشوف الحالات اللاحقة بس", () => {
    expect(availableTargets({ from: "design", cancelled: false, role: "technician" })).toEqual([
      "manufacture",
      "ready",
      "delivered",
    ]);
  });

  it("صاحب المعمل يشوف كل الحالات غير الحالية", () => {
    expect(availableTargets({ from: "design", cancelled: false, role: "owner" })).toEqual([
      "receive",
      "manufacture",
      "ready",
      "delivered",
    ]);
  });

  it("الملغي ما لوش أهداف", () => {
    expect(availableTargets({ from: "design", cancelled: true, role: "owner" })).toEqual([]);
  });
});

describe("nextStatus", () => {
  it("الخطوة اللي بعد استلام هي تصميم", () => {
    expect(nextStatus("receive")).toBe("design");
  });

  it("بعد اتسلم مفيش خطوة", () => {
    expect(nextStatus("delivered")).toBeNull();
  });
});

describe("isLate", () => {
  const today = "2026-11-23";

  it("ميعاد فات ولسه مش متسلم = متأخر", () => {
    expect(isLate({ dueDate: "2026-11-22", status: "manufacture", cancelled: false, today })).toBe(true);
  });

  it("اليوم نفسه مش متأخر", () => {
    expect(isLate({ dueDate: "2026-11-23", status: "manufacture", cancelled: false, today })).toBe(false);
  });

  it("المتسلم مش متأخر حتى لو الميعاد فات", () => {
    expect(isLate({ dueDate: "2026-11-01", status: "delivered", cancelled: false, today })).toBe(false);
  });

  it("الملغي مش متأخر", () => {
    expect(isLate({ dueDate: "2026-11-01", status: "receive", cancelled: true, today })).toBe(false);
  });

  it("طلب الدكتور قبل التأكيد مش متأخر", () => {
    expect(isLate({ dueDate: "2026-11-01", status: "receive", cancelled: false, today, awaitingLab: true })).toBe(false);
  });
});

describe("dueDateAfterConfirm", () => {
  it("أيام الانتظار تتضاف على التسليم", () => {
    expect(dueDateAfterConfirm({ receivedOn: "2026-11-01", dueDate: "2026-11-05", confirmedOn: "2026-11-03" })).toBe(
      "2026-11-07",
    );
  });
});

import { describe, expect, it } from "vitest";
import { toAssignees } from "./assignees";

describe("toAssignees", () => {
  it("بيطلّع المالك والفنيين الشغّالين بس، الفنيين الأول", () => {
    const out = toAssignees([
      { id: "o", full_name: "المالك", role: "owner", active: true },
      { id: "t2", full_name: "ياسر", role: "technician", active: true },
      { id: "t1", full_name: "أحمد", role: "technician", active: true },
      { id: "x", full_name: "موقوف", role: "technician", active: false },
      { id: "y", full_name: "مؤرشف", role: "technician", active: true, archived_at: "2026-01-01T00:00:00Z" },
      { id: "d", full_name: "دكتور", role: "doctor", active: true },
    ]);
    expect(out.map((p) => p.id)).toEqual(["t1", "t2", "o"]);
  });

  it("اسم فاضي بيتحوّل لاسم بديل", () => {
    expect(toAssignees([{ id: "t", full_name: "  ", role: "technician", active: true }])[0].name).toBe("بدون اسم");
  });
});

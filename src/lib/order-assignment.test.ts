import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { orderAssignedNotify } from "./notify-events";
import { buildNotification } from "./notify-templates";

const base = {
  labId: "lab1",
  orderId: "o1",
  assigneeId: "tech1",
  assignerId: "owner1",
  patientName: "مريض",
  doctorName: "أحمد",
  at: new Date("2026-11-30T10:00:00Z"),
};

describe("orderAssignedNotify", () => {
  it("للفني المسند له بس", () => {
    const input = orderAssignedNotify(base);
    expect(input).toMatchObject({ kind: "order_assigned", recipients: ["tech1"], actorUserId: "owner1", refId: "o1" });
  });

  it("مفيش إشعار لو المالك سند لنفسه", () => {
    expect(orderAssignedNotify({ ...base, assigneeId: "owner1" })).toBeNull();
  });

  it("الضغطة المزدوجة نفس المفتاح، وإسناد بعد 10 دقايق مفتاح جديد", () => {
    const a = orderAssignedNotify(base)?.dedupeKey;
    const b = orderAssignedNotify({ ...base, at: new Date("2026-11-30T10:01:00Z") })?.dedupeKey;
    const c = orderAssignedNotify({ ...base, at: new Date("2026-11-30T10:20:00Z") })?.dedupeKey;
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("نص الفني من غير سعر أو تليفون", () => {
    const input = orderAssignedNotify({ ...base, patientName: "مريض 01012345678 500 جنيه" });
    const content = buildNotification("order_assigned", input?.params ?? {}, "technician");
    expect(content?.title).toBe("اتسندلك طلب جديد");
    expect(content?.url).toBe("/orders/o1");
    expect(content?.body).not.toMatch(/01012345678/);
    expect(content?.body).not.toMatch(/جنيه/);
  });
});

describe("migration 047", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/047_order_assignment.sql"), "utf8");
  it("idempotent وبيحمي الإسناد", () => {
    expect(sql).toContain("add column if not exists assigned_to uuid references public.profiles(id) on delete set null");
    expect(sql).toContain("create index if not exists orders_assigned_to_idx");
    expect(sql).toContain("drop trigger if exists orders_assign_guard");
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = public");
    expect(sql).toMatch(/not public\.is_owner\(\)/);
  });
});

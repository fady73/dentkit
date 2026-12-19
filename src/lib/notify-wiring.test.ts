import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// فحص ثابت لمكان استدعاء الإشعارات في الـ actions: لازم بعد نجاح التعديل في الداتابيز ومش قبله،
// ومن غير await (fire-and-forget)، وبس في الأحداث المعتمدة.
const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");

function indexOfOrFail(code: string, needle: string, from = 0): number {
  const index = code.indexOf(needle, from);
  expect(index, `مش لاقي: ${needle}`).toBeGreaterThanOrEqual(0);
  return index;
}

describe("الإشعارات بعد نجاح العملية", () => {
  it("طلب الدكتور من لينكه: new_order بعد حفظ الطلب، وplan_limit لما الحد يمنع", () => {
    const code = read("src/app/d/[token]/actions.ts");
    const insert = indexOfOrFail(code, 'admin.from("orders").insert');
    const errorReturn = indexOfOrFail(code, 'return fail("ما قدرناش نبعت الطلب. جرّب تاني.")', insert);
    const notify = indexOfOrFail(code, "newOrderNotify(");
    expect(notify).toBeGreaterThan(errorReturn);
    expect(indexOfOrFail(code, "blocked: true")).toBeLessThan(errorReturn);
  });

  it("إيصال الدكتور: payment_transfer بعد حفظ الإيصال (مش لو فشل)", () => {
    const code = read("src/app/d/[token]/actions.ts");
    const insert = indexOfOrFail(code, 'admin.from("payment_claims").insert');
    const failure = indexOfOrFail(code, 'return fail("ما قدرناش نسجّل الإيصال. جرّب تاني.")', insert);
    expect(indexOfOrFail(code, "paymentTransferNotify(")).toBeGreaterThan(failure);
  });

  it("تغيير الحالة: tech_status بعد تحديث الطلب وتسجيل الحدث", () => {
    const code = read("src/app/(app)/orders/actions.ts");
    const fn = indexOfOrFail(code, "export async function changeStatus");
    const update = indexOfOrFail(code, 'supabase.from("orders").update(patch)', fn);
    const failure = indexOfOrFail(code, 'return fail(permErrorMessage(error.message) ?? (error.message || "ما قدرناش نغيّر الحالة."))', update);
    expect(indexOfOrFail(code, "techStatusNotify(", fn)).toBeGreaterThan(failure);
  });

  it("الطلب اللي المعمل بيعمله بنفسه مفيهوش new_order، وبس استهلاك الحد", () => {
    const code = read("src/app/(app)/orders/actions.ts");
    expect(code).not.toContain("newOrderNotify");
    const fn = indexOfOrFail(code, "export async function createOrder");
    // بعد تسجيل الطلب وحدث الاستلام، وفي after() عشان ما يأخرش الرد
    const created = indexOfOrFail(code, 'supabase.from("order_events").insert', fn);
    expect(indexOfOrFail(code, "after(() => fireOrdersUsage({ labId: ctx.lab.id, access }))", fn)).toBeGreaterThan(created);
  });

  it("تأكيد ورفض الإيصال: push للدكتور بعد نجاح الـ RPC، ومفيش إشعار للطاقم", () => {
    const code = read("src/app/(app)/accounts/actions.ts");
    const confirmRpc = indexOfOrFail(code, 'supabase.rpc("confirm_payment_claim"');
    const confirmFail = indexOfOrFail(code, 'ما قدرناش نأكد الإيصال', confirmRpc);
    const confirmPush = indexOfOrFail(code, 'result: "confirmed"');
    expect(confirmPush).toBeGreaterThan(confirmFail);

    const rejectRpc = indexOfOrFail(code, 'supabase.rpc("reject_payment_claim"');
    const rejectFail = indexOfOrFail(code, 'ما قدرناش نرفض الإيصال', rejectRpc);
    expect(indexOfOrFail(code, 'result: "rejected"')).toBeGreaterThan(rejectFail);

    expect(code).not.toMatch(/fireNotify|notifyLab/);
  });

  it("تغيير باسورد فني: بعد نجاح الـ service، وبس هنا في الفريق (مفيش push لإضافة أو إيقاف)", () => {
    const code = read("src/app/(app)/users/actions.ts");
    const fn = indexOfOrFail(code, "export async function changeTechnicianPassword");
    const failure = indexOfOrFail(code, "if (!result.ok) return failureResult(result);", fn);
    expect(indexOfOrFail(code, "passwordChangedNotify(", fn)).toBeGreaterThan(failure);
    expect(code.match(/fireNotify\(/g)).toHaveLength(1);
    expect(code).not.toMatch(/newOrderNotify|techStatusNotify|labSuspendedNotify/);
  });

  it("تغيير الباسورد بنفسه: بعد نجاح changeOwnPassword", () => {
    const code = read("src/app/(app)/settings/actions.ts");
    const fn = indexOfOrFail(code, "export async function changeMyPassword");
    const failure = indexOfOrFail(code, "if (!result.ok) return fail(result.error);", fn);
    expect(indexOfOrFail(code, "passwordChangedNotify(", fn)).toBeGreaterThan(failure);
  });

  it("إيقاف المعمل: lab_suspended بعد نجاح التحديث (مش لو فشل)", () => {
    const code = read("src/app/admin/actions.ts");
    const fn = indexOfOrFail(code, "export async function suspendLab");
    const failure = indexOfOrFail(code, "redirect(`${back}?err=suspend`)", fn);
    expect(indexOfOrFail(code, "labSuspendedNotify(", fn)).toBeGreaterThan(failure);
    // الباقة والتجديد مفيهمش إشعار (مفيش kind مناسب لسه)
    const activate = indexOfOrFail(code, "export async function activatePlan");
    const activateEnd = indexOfOrFail(code, "export async function downgradeToTrial");
    expect(code.slice(activate, activateEnd)).not.toMatch(/fireNotify|notifyLab/);
  });

  it("مفيش await قدام أي fire* (fire-and-forget)", () => {
    for (const file of [
      "src/app/d/[token]/actions.ts",
      "src/app/(app)/orders/actions.ts",
      "src/app/(app)/accounts/actions.ts",
      "src/app/(app)/users/actions.ts",
      "src/app/(app)/settings/actions.ts",
      "src/app/admin/actions.ts",
      "src/app/send/[token]/actions.ts",
    ]) {
      expect(read(file), file).not.toMatch(/await\s+fire[A-Z]/);
    }
  });
});

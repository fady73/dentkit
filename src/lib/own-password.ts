import type { AuditAction } from "@/lib/audit";
import { RATE, isRateLimited, rateSince, validatePassword } from "@/lib/team-service";

// تغيير الباسورد الشخصي (مالك أو فني): لازم القديمة. المحاولات الغلط بتتعدّ وبتتسجّل (من غير الباسورد نفسه).

export interface OwnPasswordPorts {
  /** عدد المحاولات الغلط في الفترة */
  failedCount(sinceIso: string): Promise<number>;
  verifyCurrent(current: string): Promise<boolean>;
  /** بيرمي لو فشل التسجيل */
  audit(action: AuditAction, details: Record<string, unknown>): Promise<void>;
  updatePassword(password: string): Promise<{ ok: true } | { ok: false; weak?: string }>;
}

export type OwnPasswordResult = { ok: true } | { ok: false; error: string };

export async function changeOwnPassword(
  ports: OwnPasswordPorts,
  input: { current: string; password: string; confirm: string },
): Promise<OwnPasswordResult> {
  const { current, password, confirm } = input;
  if (!current) return { ok: false, error: "اكتب كلمة المرور الحالية." };
  const invalid = validatePassword(password);
  if (invalid) return { ok: false, error: invalid.replace("كلمة المرور ", "كلمة المرور الجديدة ") };
  if (password !== confirm) return { ok: false, error: "كلمتين المرور الجديدة مش زي بعض." };
  if (password === current) return { ok: false, error: "الباسورد الجديدة لازم تكون غير القديمة." };

  const rule = RATE.ownPasswordFailed;
  if (isRateLimited(await ports.failedCount(rateSince(rule)), rule)) {
    return { ok: false, error: "جرّبت كلمة المرور الحالية غلط كتير. استنى 15 دقيقة وجرّب تاني." };
  }

  if (!(await ports.verifyCurrent(current))) {
    try {
      await ports.audit("team_password_self_failed", {});
    } catch (error) {
      console.error("[own password] audit failed", error);
    }
    return { ok: false, error: "كلمة المرور الحالية غلط." };
  }

  try {
    await ports.audit("team_password_self", {});
  } catch {
    return { ok: false, error: "ما قدرناش نسجّل العملية، فالباسورد ما اتغيّرش. جرّب تاني." };
  }

  const updated = await ports.updatePassword(password);
  if (!updated.ok) {
    return { ok: false, error: updated.weak ? `كلمة المرور ضعيفة: ${updated.weak}` : "ما قدرناش نغيّر كلمة المرور. جرّب تاني." };
  }
  return { ok: true };
}

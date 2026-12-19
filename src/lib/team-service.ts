import type { AuditAction } from "@/lib/audit";
import { PERM_COLUMN, PERM_KEYS, type TeamPerms } from "@/lib/team-perms";

// منطق إدارة الفريق (إضافة فني، باسورد، إيقاف، مسح). مفيش هنا أي اتصال حقيقي بالداتابيز:
// كل حاجة بتعدّي على TeamPorts، فنقدر نختبر القواعد بـ ports مزيّفة.
// الـ ports الحقيقية في team-ports.ts (server-only) بتستخدم service role.
//
// القواعد:
//  - أول خطوة دايمًا isOwner() بجلسة المستخدم. لو مش مالك: مفيش أي نداء للـ admin.
//  - الفني لازم يطلع من members() (RPC للمالك بس ومقيّد بمعمله)، يعني فني معمل تاني "مش موجود".
//  - الـ audit بيتكتب قبل أي تغيير، ولو فشل العملية بتتلغي. الباسورد ما بيتكتبش في أي مكان.

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;

/** حدود المعدّل: العدد الأقصى في الفترة (بالدقايق) */
export const RATE = {
  create: { max: 10, windowMin: 60, scope: "lab" },
  password: { max: 10, windowMin: 15, scope: "actor" },
  ownPasswordFailed: { max: 5, windowMin: 15, scope: "actor" },
} as const;

export type RateRule = { max: number; windowMin: number; scope: "lab" | "actor" };

export function isRateLimited(count: number, rule: RateRule): boolean {
  return count >= rule.max;
}

export function rateSince(rule: RateRule, now = Date.now()): string {
  return new Date(now - rule.windowMin * 60_000).toISOString();
}

export type TeamMember = {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
  active: boolean;
  created_at?: string;
  last_sign_in_at?: string | null;
  can_create_orders?: boolean | null;
  can_change_status?: boolean | null;
  sees_all_orders?: boolean | null;
};

export type ProfilePatch = {
  active?: boolean;
  archived_at?: string | null;
  email?: string;
  can_create_orders?: boolean;
  can_change_status?: boolean;
  sees_all_orders?: boolean;
};

export type TeamAccess = { planName: string; usersLimit: number | null };

export type AuthCreateResult = { id: string } | { error: "exists" | "invalid" | "failed"; message?: string };
export type ProfileWrite = "ok" | "limit" | "failed";

export interface TeamPorts {
  /** is_owner() بجلسة المستخدم الحالي */
  isOwner(): Promise<boolean>;
  /** team_members(): فريق معمل المالك بس (من غير المؤرشفين) */
  members(): Promise<TeamMember[]>;
  /** عدد المستخدمين الشغّالين في معمل المالك */
  activeCount(): Promise<number>;
  /** عدد صفوف audit_log من الفترة دي (بالمعمل أو بالمنفّذ) */
  recentCount(action: AuditAction, sinceIso: string, scope: "lab" | "actor"): Promise<number>;
  /** بيكتب في audit_log. لو فشل بيرمي، والعملية متكملش. */
  audit(action: AuditAction, details: Record<string, unknown>): Promise<void>;
  createAuthUser(input: { email: string; password: string; fullName: string }): Promise<AuthCreateResult>;
  insertProfile(row: { id: string; fullName: string; email: string }): Promise<ProfileWrite>;
  deleteAuthUser(id: string): Promise<boolean>;
  updateAuthUser(id: string, attrs: { password?: string; email?: string; banned?: boolean }): Promise<boolean>;
  setProfile(id: string, patch: ProfilePatch): Promise<ProfileWrite>;
  /** فصل كل جلسات المستخدم فورًا */
  revokeSessions(id: string): Promise<boolean>;
  /** فك إسناد الطلبات المفتوحة (مش متسلمة ومش ملغية) من المستخدم ده. بيرجّع العدد */
  unassignOpenOrders(id: string): Promise<number>;
}

export type TeamErrorCode = "forbidden" | "rate" | "limit" | "exists" | "invalid" | "not_found" | "failed" | "audit";
export type TeamFail = { ok: false; code: TeamErrorCode; message: string };
export type TeamResult<T extends object = object> = ({ ok: true } & T) | TeamFail;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(code: TeamErrorCode, message: string): TeamFail {
  return { ok: false, code, message };
}

export function limitMessage(access: TeamAccess): string {
  const limit = access.usersLimit ?? 0;
  return `وصلت للحد (${limit} ${limit === 1 ? "مستخدم" : "مستخدمين"}) في باقة ${access.planName}.`;
}

export function archivedEmail(userId: string): string {
  return `deleted+${userId}@invalid.local`;
}

async function writeAudit(
  ports: TeamPorts,
  action: AuditAction,
  details: Record<string, unknown>,
): Promise<TeamFail | null> {
  try {
    await ports.audit(action, details);
    return null;
  } catch {
    return fail("audit", "ما قدرناش نسجّل العملية في السجل، فمحصلش تغيير. جرّب تاني.");
  }
}

export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `كلمة المرور ${PASSWORD_MIN} حروف على الأقل.`;
  if (password.length > PASSWORD_MAX) return `كلمة المرور طويلة (${PASSWORD_MAX} حرف كحد أقصى).`;
  return null;
}

// الفني المستهدف: لازم يكون في members() بتاعة المالك (نفس المعمل) وبدور فني
async function findTechnician(ports: TeamPorts, userId: string): Promise<TeamMember | TeamFail> {
  const members = await ports.members();
  const target = members.find((member) => member.id === userId);
  if (!target || target.role !== "technician") return fail("not_found", "الفني مش موجود في معملك.");
  return target;
}

function isFail(value: TeamMember | TeamFail): value is TeamFail {
  return "ok" in value;
}

function targetDetails(target: TeamMember): Record<string, unknown> {
  return { target_user_id: target.id, target_email: target.email, target_name: target.full_name };
}

export async function createTechnician(
  ports: TeamPorts,
  access: TeamAccess,
  input: { fullName: string; email: string; password: string },
): Promise<TeamResult<{ email: string }>> {
  if (!(await ports.isOwner())) return fail("forbidden", "إضافة الفنيين لصاحب المعمل بس.");

  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  if (fullName.length < 2 || fullName.length > 80) return fail("invalid", "اكتب اسم الفني (من حرفين لـ 80).");
  if (email.length > 254 || !EMAIL.test(email)) return fail("invalid", "اكتب بريد صحيح.");
  const passwordError = validatePassword(input.password);
  if (passwordError) return fail("invalid", passwordError);

  const rule = RATE.create;
  if (isRateLimited(await ports.recentCount("team_create", rateSince(rule), rule.scope), rule)) {
    return fail("rate", "عملت محاولات كتير. جرّب تاني بعد شوية.");
  }

  if (access.usersLimit !== null && (await ports.activeCount()) >= access.usersLimit) {
    return fail("limit", limitMessage(access));
  }

  const audited = await writeAudit(ports, "team_create", { target_email: email, target_name: fullName });
  if (audited) return audited;

  const created = await ports.createAuthUser({ email, password: input.password, fullName });
  if ("error" in created) {
    if (created.error === "exists") return fail("exists", "الإيميل ده مستخدم.");
    if (created.error === "invalid") return fail("invalid", created.message || "كلمة المرور أو الإيميل مش مقبولين.");
    return fail("failed", "ما قدرناش ننشئ الحساب. جرّب تاني.");
  }

  const profile = await ports.insertProfile({ id: created.id, fullName, email });
  if (profile !== "ok") {
    // مفيش حساب من غير معمل: بنرجّع الحساب اللي اتعمل
    await ports.deleteAuthUser(created.id);
    if (profile === "limit") return fail("limit", limitMessage(access));
    return fail("failed", "ما قدرناش نربط الفني بالمعمل. جرّب تاني.");
  }

  return { ok: true, email };
}

export async function changeTechnicianPassword(
  ports: TeamPorts,
  input: { userId: string; password: string },
): Promise<TeamResult<{ sessionsRevoked: boolean }>> {
  if (!(await ports.isOwner())) return fail("forbidden", "تغيير الباسورد لصاحب المعمل بس.");
  const passwordError = validatePassword(input.password);
  if (passwordError) return fail("invalid", passwordError);

  const target = await findTechnician(ports, input.userId);
  if (isFail(target)) return target;

  const rule = RATE.password;
  if (isRateLimited(await ports.recentCount("team_password", rateSince(rule), rule.scope), rule)) {
    return fail("rate", "غيّرت باسوردات كتير في وقت قصير. جرّب تاني بعد شوية.");
  }

  const audited = await writeAudit(ports, "team_password", targetDetails(target));
  if (audited) return audited;

  if (!(await ports.updateAuthUser(target.id, { password: input.password }))) {
    return fail("failed", "ما قدرناش نغيّر الباسورد. جرّب تاني.");
  }
  const sessionsRevoked = await ports.revokeSessions(target.id);
  return { ok: true, sessionsRevoked };
}

export async function suspendTechnician(
  ports: TeamPorts,
  input: { userId: string },
): Promise<TeamResult<{ sessionsRevoked: boolean; unassigned: number }>> {
  if (!(await ports.isOwner())) return fail("forbidden", "الإيقاف لصاحب المعمل بس.");
  const target = await findTechnician(ports, input.userId);
  if (isFail(target)) return target;

  const audited = await writeAudit(ports, "team_suspend", targetDetails(target));
  if (audited) return audited;

  // الأول الحالة في الداتابيز (بتقفل كل الـ RLS فورًا)، وبعدين الحظر وفصل الجلسات
  if ((await ports.setProfile(target.id, { active: false })) !== "ok") {
    return fail("failed", "ما قدرناش نوقف الفني. جرّب تاني.");
  }
  const banned = await ports.updateAuthUser(target.id, { banned: true });
  const revoked = await ports.revokeSessions(target.id);
  // الطلبات المفتوحة ما تفضلش مسندة لحد موقوف: بترجع "مش متسندة" عشان المالك يوزّعها تاني
  const unassigned = await ports.unassignOpenOrders(target.id).catch(() => 0);
  return { ok: true, sessionsRevoked: banned && revoked, unassigned };
}

export async function activateTechnician(
  ports: TeamPorts,
  access: TeamAccess,
  input: { userId: string },
): Promise<TeamResult> {
  if (!(await ports.isOwner())) return fail("forbidden", "التفعيل لصاحب المعمل بس.");
  const target = await findTechnician(ports, input.userId);
  if (isFail(target)) return target;
  if (target.active) return { ok: true };

  if (access.usersLimit !== null && (await ports.activeCount()) >= access.usersLimit) {
    return fail("limit", limitMessage(access));
  }

  const audited = await writeAudit(ports, "team_activate", targetDetails(target));
  if (audited) return audited;

  const written = await ports.setProfile(target.id, { active: true });
  if (written === "limit") return fail("limit", limitMessage(access));
  if (written !== "ok") return fail("failed", "ما قدرناش نفعّل الفني. جرّب تاني.");

  if (!(await ports.updateAuthUser(target.id, { banned: false }))) {
    await ports.setProfile(target.id, { active: false });
    return fail("failed", "ما قدرناش نفتح الحظر عن الحساب. جرّب تاني.");
  }
  return { ok: true };
}

export type RemoveMode = "deleted" | "archived";

export async function removeTechnician(
  ports: TeamPorts,
  input: { userId: string },
  now: () => Date = () => new Date(),
): Promise<TeamResult<{ mode: RemoveMode }>> {
  if (!(await ports.isOwner())) return fail("forbidden", "المسح لصاحب المعمل بس.");
  const target = await findTechnician(ports, input.userId);
  if (isFail(target)) return target;

  const audited = await writeAudit(ports, "team_delete", targetDetails(target));
  if (audited) return audited;

  // يطلع فورًا حتى لو المسح الفعلي فشل
  await ports.setProfile(target.id, { active: false });
  await ports.updateAuthUser(target.id, { banned: true });
  await ports.revokeSessions(target.id);
  // قبل المسح: الطلبات المفتوحة بترجع "مش متسندة" (المسح نفسه بيفضّي كل الإسنادات حتى المقفولة)
  await ports.unassignOpenOrders(target.id).catch(() => 0);

  if (await ports.deleteAuthUser(target.id)) return { ok: true, mode: "deleted" };

  // ليه سجلات (مصروفات ومدفوعات...): أرشفة. الاسم بيفضل على السجلات القديمة والإيميل بيتحرر.
  const email = archivedEmail(target.id);
  const archived = await ports.setProfile(target.id, {
    active: false,
    archived_at: now().toISOString(),
    email,
  });
  if (archived !== "ok") return fail("failed", "ما قدرناش نمسح الفني. جرّب تاني.");
  await ports.updateAuthUser(target.id, { email, banned: true });
  try {
    await ports.audit("team_archive", { ...targetDetails(target), reason: "has_records" });
  } catch (error) {
    console.error("[team] archive audit failed", error);
  }
  return { ok: true, mode: "archived" };
}

/** صلاحيات الفني من الصف بتاعه (العمود الناقص = مسموح) */
export function memberPerms(member: TeamMember): TeamPerms {
  return {
    createOrders: member.can_create_orders !== false,
    changeStatus: member.can_change_status !== false,
    allOrders: member.sees_all_orders !== false,
  };
}

export async function updateTechnicianPerms(
  ports: TeamPorts,
  input: { userId: string; perms: TeamPerms },
): Promise<TeamResult<{ unassignedHidden: boolean }>> {
  if (!(await ports.isOwner())) return fail("forbidden", "الصلاحيات لصاحب المعمل بس.");
  const target = await findTechnician(ports, input.userId);
  if (isFail(target)) return target;

  const before = memberPerms(target);
  const changed = PERM_KEYS.filter((key) => before[key] !== input.perms[key]);
  if (!changed.length) return { ok: true, unassignedHidden: false };

  const audited = await writeAudit(ports, "team_perms", {
    ...targetDetails(target),
    from: before,
    to: input.perms,
  });
  if (audited) return audited;

  const patch: ProfilePatch = {};
  for (const key of PERM_KEYS) patch[PERM_COLUMN[key]] = input.perms[key];
  const written = await ports.setProfile(target.id, patch);
  if (written !== "ok") return fail("failed", "ما قدرناش نحفظ الصلاحيات. اتأكد إن تحديث قاعدة البيانات 057 اتطبّق.");
  return { ok: true, unassignedHidden: !input.perms.allOrders };
}

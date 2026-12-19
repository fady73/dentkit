import type { AuditAction } from "@/lib/audit";
import { INVITE_DAYS } from "@/lib/invite-constants";
import { PASSWORD_MAX, PASSWORD_MIN, limitMessage, type AuthCreateResult, type ProfileWrite, type TeamAccess } from "@/lib/team-service";

// دعوة الفني بلينك: المالك بيعمل لينك لمرة واحدة صالح INVITE_DAYS يوم، والفني بيفتحه ويعمل حسابه بنفسه.
// زي team-service: مفيش داتابيز هنا، كل حاجة من ports عشان نختبر القواعد.
//  - عمل الدعوة وإلغاؤها: المالك بس (is_owner بجلسته)، وحد المستخدمين بيتشيك.
//  - قبول الدعوة: من غير جلسة. اللينك لازم يكون موجود، مش مستخدم، مش ملغي، ومش منتهي.
//    الدعوة بتتحجز (claim) بشكل ذرّي قبل ما الفني يتربط بالمعمل، فاللينك ما يتستخدمش مرتين.

export { INVITE_DAYS };
export const INVITE_RATE = { max: 20, windowMin: 60 } as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN = /^[A-Za-z0-9_-]{32,128}$/;

export type InviteRow = {
  id: string;
  labId: string;
  labName: string;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
};

export type InviteState = "ok" | "missing" | "used" | "revoked" | "expired";

export function inviteState(invite: InviteRow | null, now: Date): InviteState {
  if (!invite) return "missing";
  if (invite.revokedAt) return "revoked";
  if (invite.usedAt) return "used";
  if (Date.parse(invite.expiresAt) <= now.getTime()) return "expired";
  return "ok";
}

export const INVITE_STATE_TEXT: Record<Exclude<InviteState, "ok">, string> = {
  missing: "اللينك ده مش صحيح. اطلب من صاحب المعمل لينك جديد.",
  used: "اللينك ده اتستخدم قبل كده. لو إنت عملت حسابك، ادخل من صفحة الدخول.",
  revoked: "صاحب المعمل لغى اللينك ده. اطلب منه لينك جديد.",
  expired: `اللينك ده خلص (صالح ${INVITE_DAYS} أيام بس). اطلب من صاحب المعمل لينك جديد.`,
};

export function isInviteToken(value: string): boolean {
  return TOKEN.test(value);
}

export type InviteFail = { ok: false; code: "forbidden" | "rate" | "limit" | "invalid" | "exists" | "state" | "failed" | "audit"; message: string };

function fail(code: InviteFail["code"], message: string): InviteFail {
  return { ok: false, code, message };
}

// ===== المالك =====

export interface OwnerInvitePorts {
  isOwner(): Promise<boolean>;
  activeCount(): Promise<number>;
  recentCount(action: AuditAction, sinceIso: string): Promise<number>;
  audit(action: AuditAction, details: Record<string, unknown>): Promise<void>;
  newToken(): string;
  insertInvite(row: { token: string; expiresAt: string }): Promise<{ id: string } | null>;
  /** بيلغي دعوة معمل المالك لو لسه ما اتستخدمتش. false لو مش موجودة */
  revokeInvite(id: string, atIso: string): Promise<boolean>;
}

export async function createInvite(
  ports: OwnerInvitePorts,
  access: TeamAccess,
  now: Date = new Date(),
): Promise<{ ok: true; token: string; expiresAt: string } | InviteFail> {
  if (!(await ports.isOwner())) return fail("forbidden", "دعوة الفنيين لصاحب المعمل بس.");
  if (access.usersLimit !== null && (await ports.activeCount()) >= access.usersLimit) {
    return fail("limit", limitMessage(access));
  }
  const since = new Date(now.getTime() - INVITE_RATE.windowMin * 60_000).toISOString();
  if ((await ports.recentCount("team_invite", since)) >= INVITE_RATE.max) {
    return fail("rate", "عملت لينكات كتير. جرّب تاني بعد شوية.");
  }

  const token = ports.newToken();
  const expiresAt = new Date(now.getTime() + INVITE_DAYS * 86_400_000).toISOString();
  try {
    await ports.audit("team_invite", { expires_at: expiresAt });
  } catch {
    return fail("audit", "ما قدرناش نسجّل العملية في السجل، فمحصلش تغيير. جرّب تاني.");
  }
  const inserted = await ports.insertInvite({ token, expiresAt });
  if (!inserted) return fail("failed", "ما قدرناش نعمل اللينك. اتأكد إن تحديث قاعدة البيانات 057 اتطبّق.");
  return { ok: true, token, expiresAt };
}

export async function revokeInvite(
  ports: OwnerInvitePorts,
  input: { inviteId: string },
  now: Date = new Date(),
): Promise<{ ok: true } | InviteFail> {
  if (!(await ports.isOwner())) return fail("forbidden", "إلغاء الدعوات لصاحب المعمل بس.");
  try {
    await ports.audit("team_invite_revoke", { invite_id: input.inviteId });
  } catch {
    return fail("audit", "ما قدرناش نسجّل العملية في السجل، فمحصلش تغيير. جرّب تاني.");
  }
  if (!(await ports.revokeInvite(input.inviteId, now.toISOString()))) return fail("state", "الدعوة مش موجودة أو اتستخدمت.");
  return { ok: true };
}

// ===== الفني بيقبل الدعوة =====

export interface JoinPorts {
  findInvite(token: string): Promise<InviteRow | null>;
  /** حد المستخدمين للمعمل، أو null لو الحساب مقفول (التجربة أو الاشتراك خلص) */
  labAccess(labId: string): Promise<{ locked: boolean; access: TeamAccess }>;
  labActiveCount(labId: string): Promise<number>;
  createAuthUser(input: { email: string; password: string; fullName: string }): Promise<AuthCreateResult>;
  deleteAuthUser(id: string): Promise<boolean>;
  /** حجز ذرّي: بينجح بس لو الدعوة لسه ما اتستخدمتش ولا اتلغت ولا خلصت */
  claimInvite(inviteId: string, userId: string, atIso: string): Promise<boolean>;
  /** فك الحجز لو ربط الفني بالمعمل فشل، عشان اللينك يفضل صالح */
  releaseInvite(inviteId: string): Promise<void>;
  insertProfile(row: { id: string; labId: string; fullName: string; email: string }): Promise<ProfileWrite>;
  audit(labId: string, actor: { userId: string; email: string }, action: AuditAction, details: Record<string, unknown>): Promise<void>;
}

export async function acceptInvite(
  ports: JoinPorts,
  input: { token: string; fullName: string; email: string; password: string },
  now: Date = new Date(),
): Promise<{ ok: true; email: string; labId: string } | InviteFail> {
  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  if (!isInviteToken(input.token)) return fail("state", INVITE_STATE_TEXT.missing);
  if (fullName.length < 2 || fullName.length > 80) return fail("invalid", "اكتب اسمك (من حرفين لـ 80).");
  if (email.length > 254 || !EMAIL.test(email)) return fail("invalid", "اكتب بريد صحيح.");
  if (input.password.length < PASSWORD_MIN) return fail("invalid", `كلمة المرور ${PASSWORD_MIN} حروف على الأقل.`);
  if (input.password.length > PASSWORD_MAX) return fail("invalid", `كلمة المرور طويلة (${PASSWORD_MAX} حرف كحد أقصى).`);

  const invite = await ports.findInvite(input.token);
  const state = inviteState(invite, now);
  if (state !== "ok" || !invite) return fail("state", INVITE_STATE_TEXT[state === "ok" ? "missing" : state]);

  const lab = await ports.labAccess(invite.labId);
  if (lab.locked) return fail("state", "حساب المعمل مقفول دلوقتي. كلّم صاحب المعمل.");
  if (lab.access.usersLimit !== null && (await ports.labActiveCount(invite.labId)) >= lab.access.usersLimit) {
    return fail("limit", "المعمل وصل لحد المستخدمين. كلّم صاحب المعمل.");
  }

  const created = await ports.createAuthUser({ email, password: input.password, fullName });
  if ("error" in created) {
    if (created.error === "exists") return fail("exists", "الإيميل ده عنده حساب بالفعل. ادخل من صفحة الدخول أو استخدم إيميل تاني.");
    if (created.error === "invalid") return fail("invalid", created.message || "كلمة المرور أو الإيميل مش مقبولين.");
    return fail("failed", "ما قدرناش نعمل الحساب. جرّب تاني.");
  }

  // الحجز قبل الربط بالمعمل: لو اتنين فتحوا نفس اللينك في نفس اللحظة واحد بس بيعدّي
  if (!(await ports.claimInvite(invite.id, created.id, now.toISOString()))) {
    await ports.deleteAuthUser(created.id);
    return fail("state", INVITE_STATE_TEXT.used);
  }

  const profile = await ports.insertProfile({ id: created.id, labId: invite.labId, fullName, email });
  if (profile !== "ok") {
    await ports.deleteAuthUser(created.id);
    await ports.releaseInvite(invite.id);
    if (profile === "limit") return fail("limit", "المعمل وصل لحد المستخدمين. كلّم صاحب المعمل.");
    return fail("failed", "ما قدرناش نربطك بالمعمل. اطلب من صاحب المعمل لينك جديد.");
  }

  try {
    await ports.audit(invite.labId, { userId: created.id, email }, "team_join", { invite_id: invite.id, target_name: fullName });
  } catch (error) {
    console.error("[invite] join audit failed", error);
  }
  return { ok: true, email, labId: invite.labId };
}

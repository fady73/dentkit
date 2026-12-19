"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { requireSession } from "@/lib/session";
import { getLabAccess } from "@/lib/plan-access";
import { getLimit, planName } from "@/lib/plans";
import {
  activateTechnician as activateTechnicianService,
  changeTechnicianPassword as changeTechnicianPasswordService,
  createTechnician as createTechnicianService,
  removeTechnician as removeTechnicianService,
  suspendTechnician as suspendTechnicianService,
  updateTechnicianPerms as updateTechnicianPermsService,
  type TeamFail,
} from "@/lib/team-service";
import { createInvite as createInviteService, revokeInvite as revokeInviteService } from "@/lib/invite-service";
import { createOwnerInvitePorts } from "@/lib/invite-ports";
import { getOrigin } from "@/lib/origin";
import { createTeamPorts } from "@/lib/team-ports";
import type { TeamActionResult, TeamFlash } from "@/lib/team-ui";
import { fireNotify, fireUsersLimit } from "@/lib/notify-hooks";
import { passwordChangedNotify } from "@/lib/notify-events";

// إضافة الفني وكل إدارته بتحصل من السيرفر بس. الحساب بيتعمل بـ service role، بعد ما team-service
// يتأكد إن اللي بينفّذ مالك (is_owner()) وإن الفني تبع معمله. الدعوة بلينك في invite-service.

async function teamContext() {
  const ctx = await requireSession();
  if (!hasAdminKey()) return null;
  const access = await getLabAccess(ctx.lab.id);
  return {
    ports: createTeamPorts({
      userDb: await createClient(),
      admin: createAdminClient(),
      actor: { userId: ctx.userId, email: ctx.email, labId: ctx.lab.id },
    }),
    access: { planName: planName(access.plan), usersLimit: getLimit(access, "users") },
    // للإشعارات بعد نجاح العملية
    labId: ctx.lab.id,
    actorName: ctx.fullName,
  };
}

const NO_KEY: TeamActionResult = { ok: false, error: "إضافة الفنيين محتاجة إعداد على السيرفر. كلّم الدعم." };

function failureResult(result: TeamFail): TeamActionResult {
  return { ok: false, error: result.message, code: result.code };
}

async function guarded<T>(run: () => Promise<T>): Promise<T | { fatal: true }> {
  try {
    return await run();
  } catch (error) {
    console.error("[team action]", error instanceof Error ? error.message : "unknown");
    return { fatal: true };
  }
}

const FATAL: TeamActionResult = { ok: false, error: "حصلت مشكلة. جرّب تاني." };

export async function createTechnician(formData: FormData): Promise<TeamActionResult> {
  const team = await teamContext();
  if (!team) return NO_KEY;
  const result = await guarded(() =>
    createTechnicianService(team.ports, team.access, {
      fullName: String(formData.get("full_name") ?? ""),
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
    }),
  );
  if ("fatal" in result) return FATAL;
  if (!result.ok) {
    // حد المستخدمين في الباقة منع الإضافة: المالك يتنبّه (مرة في الشهر)
    if (result.code === "limit" && team.access.usersLimit !== null) {
      fireUsersLimit({ labId: team.labId, limit: team.access.usersLimit });
    }
    return failureResult(result);
  }
  revalidatePath("/settings");
  return { ok: true, email: result.email };
}

export async function changeTechnicianPassword(formData: FormData): Promise<TeamActionResult> {
  const team = await teamContext();
  if (!team) return NO_KEY;
  const result = await guarded(() =>
    changeTechnicianPasswordService(team.ports, {
      userId: String(formData.get("user_id") ?? ""),
      password: String(formData.get("password") ?? ""),
    }),
  );
  if ("fatal" in result) return FATAL;
  if (!result.ok) return failureResult(result);
  // تنبيه أمان للفني اللي باسورده اتغيّر (من غير أي محتوى للباسورد). الفني اتأكد إنه من نفس المعمل جوه الـ service.
  fireNotify(
    passwordChangedNotify({
      labId: team.labId,
      userId: String(formData.get("user_id") ?? ""),
      actorName: team.actorName,
      at: new Date(),
    }),
  );
  return {
    ok: true,
    warning: result.sessionsRevoked ? undefined : "اتغيّر الباسورد، بس ما قدرناش نفصل جلساته القديمة.",
  };
}

function back(flash: TeamFlash): never {
  revalidatePath("/settings");
  redirect(`/settings?tab=team&t=${flash}`);
}

function flashFor(result: TeamFail): TeamFlash {
  switch (result.code) {
    case "limit":
      return "limit";
    case "rate":
      return "rate";
    case "forbidden":
      return "forbidden";
    case "not_found":
      return "not_found";
    default:
      return "failed";
  }
}

export async function suspendTechnician(formData: FormData): Promise<void> {
  const team = await teamContext();
  if (!team) back("failed");
  const result = await guarded(() => suspendTechnicianService(team.ports, { userId: String(formData.get("user_id") ?? "") }));
  if ("fatal" in result) back("failed");
  if (!result.ok) back(flashFor(result));
  back(result.sessionsRevoked ? "suspended" : "suspended_warn");
}

export async function activateTechnician(formData: FormData): Promise<void> {
  const team = await teamContext();
  if (!team) back("failed");
  const result = await guarded(() =>
    activateTechnicianService(team.ports, team.access, { userId: String(formData.get("user_id") ?? "") }),
  );
  if ("fatal" in result) back("failed");
  if (!result.ok) {
    if (result.code === "limit" && team.access.usersLimit !== null) {
      fireUsersLimit({ labId: team.labId, limit: team.access.usersLimit });
    }
    back(flashFor(result));
  }
  back("activated");
}

export async function removeTechnician(formData: FormData): Promise<void> {
  const team = await teamContext();
  if (!team) back("failed");
  const result = await guarded(() => removeTechnicianService(team.ports, { userId: String(formData.get("user_id") ?? "") }));
  if ("fatal" in result) back("failed");
  if (!result.ok) back(flashFor(result));
  back(result.mode === "archived" ? "archived" : "deleted");
}

// ===== صلاحيات الفني =====

export async function updateTechnicianPerms(formData: FormData): Promise<void> {
  const team = await teamContext();
  if (!team) back("failed");
  const on = (name: string) => formData.get(name) === "on";
  const result = await guarded(() =>
    updateTechnicianPermsService(team.ports, {
      userId: String(formData.get("user_id") ?? ""),
      perms: { createOrders: on("create_orders"), changeStatus: on("change_status"), allOrders: on("all_orders") },
    }),
  );
  if ("fatal" in result) back("failed");
  if (!result.ok) back(flashFor(result));
  back("perms");
}

// ===== دعوة بلينك =====

async function inviteContext() {
  const ctx = await requireSession();
  if (!hasAdminKey()) return null;
  const access = await getLabAccess(ctx.lab.id);
  return {
    ports: createOwnerInvitePorts({
      userDb: await createClient(),
      admin: createAdminClient(),
      actor: { userId: ctx.userId, email: ctx.email, labId: ctx.lab.id },
    }),
    access: { planName: planName(access.plan), usersLimit: getLimit(access, "users") },
  };
}

export type InviteActionResult = { ok: true; url: string } | { ok: false; error: string };

export async function createInviteLink(): Promise<InviteActionResult> {
  const invite = await inviteContext();
  if (!invite) return { ok: false, error: "دعوة الفنيين محتاجة إعداد على السيرفر. كلّم الدعم." };
  const result = await guarded(() => createInviteService(invite.ports, invite.access));
  if ("fatal" in result) return { ok: false, error: "حصلت مشكلة. جرّب تاني." };
  if (!result.ok) return { ok: false, error: result.message };
  revalidatePath("/settings");
  return { ok: true, url: `${await getOrigin()}/join/${result.token}` };
}

export async function revokeInviteLink(formData: FormData): Promise<void> {
  const invite = await inviteContext();
  if (!invite) back("failed");
  const result = await guarded(() => revokeInviteService(invite.ports, { inviteId: String(formData.get("invite_id") ?? "") }));
  if ("fatal" in result || !result.ok) back("failed");
  back("invite_revoked");
}

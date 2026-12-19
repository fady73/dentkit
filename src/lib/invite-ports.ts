import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { USERS_LIMIT_ERROR, accessFrom } from "@/lib/plan-access";
import { getLimit, planName } from "@/lib/plans";
import { cairoToday } from "@/lib/domain/dates";
import type { InviteRow, JoinPorts, OwnerInvitePorts } from "@/lib/invite-service";

// الـ ports الحقيقية للدعوات. server actions بس (service role).
// أي ملف فيه "use client" ممنوع يستورد من هنا.

type Actor = { userId: string; email: string; labId: string };

export function createOwnerInvitePorts(input: { userDb: SupabaseClient; admin: SupabaseClient; actor: Actor }): OwnerInvitePorts {
  const { userDb, admin, actor } = input;
  return {
    async isOwner() {
      const { data, error } = await userDb.rpc("is_owner");
      return !error && data === true;
    },
    async activeCount() {
      const { count } = await userDb.from("profiles").select("id", { count: "exact", head: true }).eq("active", true);
      return count ?? 0;
    },
    async recentCount(action, sinceIso) {
      const { count } = await admin
        .from("audit_log")
        .select("id", { count: "exact", head: true })
        .eq("action", action)
        .eq("lab_id", actor.labId)
        .gte("created_at", sinceIso);
      return count ?? 0;
    },
    async audit(action, details) {
      await writeAudit(admin, { userId: actor.userId, email: actor.email }, action, actor.labId, details);
    },
    newToken() {
      return randomBytes(32).toString("base64url");
    },
    async insertInvite({ token, expiresAt }) {
      const { data, error } = await admin
        .from("team_invites")
        .insert({ lab_id: actor.labId, token, created_by: actor.userId, expires_at: expiresAt })
        .select("id")
        .single();
      if (error || !data) {
        console.error("[invite] insert", error?.message);
        return null;
      }
      return { id: data.id as string };
    },
    async revokeInvite(id, atIso) {
      const { data, error } = await admin
        .from("team_invites")
        .update({ revoked_at: atIso })
        .eq("id", id)
        .eq("lab_id", actor.labId)
        .is("used_at", null)
        .is("revoked_at", null)
        .select("id");
      if (error) console.error("[invite] revoke", error.message);
      return !error && (data?.length ?? 0) > 0;
    },
  };
}

export function createJoinPorts(admin: SupabaseClient): JoinPorts {
  return {
    async findInvite(token) {
      const { data, error } = await admin
        .from("team_invites")
        .select("id, lab_id, expires_at, used_at, revoked_at, labs(name)")
        .eq("token", token)
        .maybeSingle();
      if (error || !data) return null;
      const lab = Array.isArray(data.labs) ? data.labs[0] : data.labs;
      return {
        id: data.id,
        labId: data.lab_id,
        labName: (lab as { name?: string } | null)?.name ?? "",
        expiresAt: data.expires_at,
        usedAt: data.used_at,
        revokedAt: data.revoked_at,
      } satisfies InviteRow;
    },
    async labAccess(labId) {
      const { data } = await admin
        .from("labs")
        .select("plan, plan_expires_at, trial_ends_at, suspended_at")
        .eq("id", labId)
        .maybeSingle();
      const access = accessFrom(data?.plan, data?.plan_expires_at, cairoToday(), data ? data.trial_ends_at : undefined);
      return {
        locked: access.locked || Boolean(data?.suspended_at),
        access: { planName: planName(access.plan), usersLimit: getLimit(access, "users") },
      };
    },
    async labActiveCount(labId) {
      const { count } = await admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("lab_id", labId)
        .eq("active", true);
      return count ?? 0;
    },
    async createAuthUser({ email, password, fullName }) {
      // مفيش lab_name في الـ metadata: handle_new_user ما بيفتحش معمل جديد
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      if (error || !data.user) {
        const code = (error as { code?: string } | null)?.code;
        const status = (error as { status?: number } | null)?.status;
        if (code === "email_exists" || code === "user_already_exists" || /already|registered|exists/i.test(error?.message ?? "")) {
          return { error: "exists" };
        }
        if (code === "weak_password" || status === 422) {
          return { error: "invalid", message: `كلمة المرور ضعيفة: ${error?.message ?? ""}`.trim() };
        }
        console.error("[invite] createUser", status, code);
        return { error: "failed" };
      }
      return { id: data.user.id };
    },
    async deleteAuthUser(id) {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) console.error("[invite] deleteUser", error.message);
      return !error;
    },
    async claimInvite(inviteId, userId, atIso) {
      const { data, error } = await admin
        .from("team_invites")
        .update({ used_at: atIso, used_by: userId })
        .eq("id", inviteId)
        .is("used_at", null)
        .is("revoked_at", null)
        .gt("expires_at", atIso)
        .select("id");
      if (error) console.error("[invite] claim", error.message);
      return !error && (data?.length ?? 0) === 1;
    },
    async releaseInvite(inviteId) {
      const { error } = await admin.from("team_invites").update({ used_at: null, used_by: null }).eq("id", inviteId);
      if (error) console.error("[invite] release", error.message);
    },
    async insertProfile({ id, labId, fullName, email }) {
      const { error } = await admin
        .from("profiles")
        .insert({ id, lab_id: labId, full_name: fullName, email, role: "technician", active: true });
      if (!error) return "ok";
      if (error.message.includes(USERS_LIMIT_ERROR)) return "limit";
      console.error("[invite] insert profile", error.message);
      return "failed";
    },
    async audit(labId, actor, action, details) {
      await writeAudit(admin, actor, action, labId, details);
    },
  };
}

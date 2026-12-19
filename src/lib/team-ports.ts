import type { SupabaseClient } from "@supabase/supabase-js";
import { USERS_LIMIT_ERROR } from "@/lib/plan-access";
import { writeAudit } from "@/lib/audit";
import type { TeamMember, TeamPorts } from "@/lib/team-service";

// الـ ports الحقيقية لإدارة الفريق. بتتستخدم من server actions بس:
//  - userDb: عميل بجلسة المستخدم (للتحقق من is_owner وقراءة فريقه بالـ RLS)
//  - admin: عميل service role (مفتاحه على السيرفر بس)
// أي ملف فيه "use client" ممنوع يستورد من هنا ولا من supabase/admin (فيه اختبار بيفحص ده).

type Actor = { userId: string; email: string; labId: string };

const BAN_FOREVER = "876000h";

export function createTeamPorts(input: { userDb: SupabaseClient; admin: SupabaseClient; actor: Actor }): TeamPorts {
  const { userDb, admin, actor } = input;

  return {
    async isOwner() {
      const { data, error } = await userDb.rpc("is_owner");
      return !error && data === true;
    },

    async members() {
      const { data, error } = await userDb.rpc("team_members");
      if (error) {
        console.error("[team] team_members", error.message);
        throw new Error("team_members_failed");
      }
      return (data ?? []) as TeamMember[];
    },

    async activeCount() {
      const { count } = await userDb.from("profiles").select("id", { count: "exact", head: true }).eq("active", true);
      return count ?? 0;
    },

    async recentCount(action, sinceIso, scope) {
      const { count } = await admin
        .from("audit_log")
        .select("id", { count: "exact", head: true })
        .eq("action", action)
        .eq(scope === "lab" ? "lab_id" : "actor_id", scope === "lab" ? actor.labId : actor.userId)
        .gte("created_at", sinceIso);
      return count ?? 0;
    },

    async audit(action, details) {
      await writeAudit(admin, { userId: actor.userId, email: actor.email }, action, actor.labId, details);
    },

    async createAuthUser({ email, password, fullName }) {
      // مفيش lab_name في الـ metadata: يعني handle_new_user ما بيفتحش معمل جديد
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
        console.error("[team] createUser", status, code);
        return { error: "failed" };
      }
      return { id: data.user.id };
    },

    async insertProfile({ id, fullName, email }) {
      const { error } = await admin.from("profiles").insert({
        id,
        lab_id: actor.labId,
        full_name: fullName,
        email,
        role: "technician",
        active: true,
      });
      if (!error) return "ok";
      if (error.message.includes(USERS_LIMIT_ERROR)) return "limit";
      console.error("[team] insert profile", error.message);
      return "failed";
    },

    async deleteAuthUser(id) {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) console.error("[team] deleteUser", error.message);
      return !error;
    },

    async updateAuthUser(id, attrs) {
      const { error } = await admin.auth.admin.updateUserById(id, {
        ...(attrs.password ? { password: attrs.password } : {}),
        ...(attrs.email ? { email: attrs.email, email_confirm: true } : {}),
        ...(attrs.banned === undefined ? {} : { ban_duration: attrs.banned ? BAN_FOREVER : "none" }),
      });
      if (error) console.error("[team] updateUserById", error.message);
      return !error;
    },

    async setProfile(id, patch) {
      const { error } = await admin.from("profiles").update(patch).eq("id", id).eq("lab_id", actor.labId);
      if (!error) return "ok";
      if (error.message.includes(USERS_LIMIT_ERROR)) return "limit";
      console.error("[team] update profile", error.message);
      return "failed";
    },

    async unassignOpenOrders(id) {
      const { data, error } = await admin
        .from("orders")
        .update({ assigned_to: null })
        .eq("lab_id", actor.labId)
        .eq("assigned_to", id)
        .neq("status", "delivered")
        .is("cancelled_at", null)
        .select("id");
      if (error) {
        console.error("[team] unassign", error.message);
        return 0;
      }
      return data?.length ?? 0;
    },

    async revokeSessions(id) {
      const { error } = await admin.rpc("team_revoke_sessions", { p_user: id });
      if (error) console.error("[team] revoke sessions", error.message);
      return !error;
    },
  };
}

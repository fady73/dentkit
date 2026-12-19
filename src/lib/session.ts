import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { LabRow, SessionContext } from "@/lib/types";
import { seesMoney, type Role } from "@/lib/domain/status";
import { getLabAccess } from "@/lib/plan-access";
import { permsFrom } from "@/lib/team-perms";

type ProfileJoin = {
  full_name: string;
  role: Role;
  active: boolean;
  can_create_orders?: boolean | null;
  can_change_status?: boolean | null;
  sees_all_orders?: boolean | null;
  labs: (LabRow & { suspended_at?: string | null }) | (LabRow & { suspended_at?: string | null })[] | null;
};

export type SessionState =
  | { state: "anonymous" }
  | { state: "no-lab"; email: string }
  | { state: "suspended"; email: string; labName: string }
  | { state: "ready"; ctx: SessionContext };

export const getSessionState = cache(async (): Promise<SessionState> => {
  const supabase = await createClient();
  // الـ proxy جدد الجلسة بالفعل؛ هنا بنتحقق من الـ JWT محلياً بدل رحلة شبكة تانية
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims?.sub) return { state: "anonymous" };
  const user = { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "" };

  const columns = "id, name, city, phone, address";
  const query = (labColumns: string, profileExtra = "") =>
    supabase
      .from("profiles")
      .select(`full_name, role, active${profileExtra}, labs(${labColumns})`)
      .eq("id", user.id)
      .maybeSingle();
  // صلاحيات الفني من migration 057، وsuspended_at من 035. لو عمود ناقص بنرجع للأقدم
  let { data, error } = await query(`${columns}, suspended_at`, ", can_create_orders, can_change_status, sees_all_orders");
  if (error) ({ data, error } = await query(`${columns}, suspended_at`));
  if (error) ({ data } = await query(columns));

  const profile = data as ProfileJoin | null;
  const lab = profile ? (Array.isArray(profile.labs) ? profile.labs[0] : profile.labs) : null;

  if (!profile || !profile.active || !lab) {
    return { state: "no-lab", email: user.email };
  }
  if (lab.suspended_at) {
    return { state: "suspended", email: user.email, labName: lab.name };
  }

  return {
    state: "ready",
    ctx: {
      userId: user.id,
      email: user.email,
      fullName: profile.full_name,
      role: profile.role,
      lab,
      perms: permsFrom(profile.role, profile),
    },
  };
});

export type SessionOptions = {
  /** الصفحة تشتغل حتى لو التجربة أو الاشتراك خلص (الاشتراك والدفع والدعم) */
  allowLocked?: boolean;
};

export async function requireSession(options: SessionOptions = {}): Promise<SessionContext> {
  const session = await getSessionState();
  if (session.state === "anonymous") redirect("/login");
  if (session.state === "no-lab") redirect("/no-lab");
  if (session.state === "suspended") redirect("/suspended");
  // التجربة (14 يوم) أو الاشتراك خلص: الحساب مقفول. المالك يروح يشترك، والفني يشوف إن الحساب مقفول
  if (!options.allowLocked && (await getLabAccess(session.ctx.lab.id)).locked) {
    redirect(session.ctx.role === "owner" ? "/subscription" : "/expired");
  }
  return session.ctx;
}

export async function requireOwner(options: SessionOptions = {}): Promise<SessionContext> {
  const ctx = await requireSession(options);
  if (ctx.role !== "owner") redirect("/orders");
  return ctx;
}

export async function requireMoney(): Promise<SessionContext> {
  const ctx = await requireSession();
  if (!seesMoney(ctx.role)) redirect("/orders");
  return ctx;
}

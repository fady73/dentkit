// تحديد مين يستلم الإشعار. دالة صافية (من غير داتابيز) عشان تتختبر.
import { isNotifyKind, isStaffKind, type NotifyAudience, type NotifyKind } from "@/lib/notify-templates";

export type ProfileRow = {
  id: string;
  lab_id?: string | null;
  role: string | null;
  active: boolean | null;
  archived_at?: string | null;
};

export type PrefRow = { user_id: string; kind: string; push: boolean; in_app: boolean };

export type Recipient = {
  userId: string;
  audience: NotifyAudience;
  /** false = التفضيل بيقفل الـ push: بنسجل الإشعار في التطبيق بس */
  push: boolean;
};

export type ResolveInput = {
  kind: NotifyKind;
  labId: string;
  profiles: readonly ProfileRow[];
  prefs?: readonly PrefRow[];
  /** اللي عمل الحدث: مبنبعتلوش (إلا لو includeActor) */
  actorUserId?: string | null;
  includeActor?: boolean;
  /** مستلمين محددين (زي الفني اللي اتسندله الطلب). لسه بيتطبق عليهم نفس قواعد النوع والحالة. */
  userIds?: readonly string[] | null;
};

function isActive(profile: ProfileRow): boolean {
  return profile.active === true && !profile.archived_at;
}

/**
 * القواعد:
 *  * بروفايلات نفس المعمل الشغالة بس (مش موقوفة ولا مؤرشفة).
 *  * نوع للمالك بس: المالك بس. نوع للطاقم: المالك والفنيين.
 *  * اللي عمل الحدث مبيستلمش.
 *  * التفضيلات: لو الـ push والتطبيق الاتنين مقفولين المستخدم بيتشال، ولو الـ push بس مقفول بيتسجل له في التطبيق من غير push.
 */
export function resolveRecipients(input: ResolveInput): Recipient[] {
  if (!isNotifyKind(input.kind)) return [];
  const staffKind = isStaffKind(input.kind);
  const wanted = input.userIds ? new Set(input.userIds) : null;
  const prefs = new Map<string, PrefRow>();
  for (const pref of input.prefs ?? []) {
    if (pref.kind === input.kind) prefs.set(pref.user_id, pref);
  }

  const seen = new Set<string>();
  const out: Recipient[] = [];
  for (const profile of input.profiles) {
    if (!profile.id || seen.has(profile.id)) continue;
    seen.add(profile.id);
    if (profile.lab_id !== undefined && profile.lab_id !== null && profile.lab_id !== input.labId) continue;
    if (!isActive(profile)) continue;
    if (wanted && !wanted.has(profile.id)) continue;
    if (!input.includeActor && input.actorUserId && profile.id === input.actorUserId) continue;

    let audience: NotifyAudience;
    if (profile.role === "owner") audience = "owner";
    else if (profile.role === "technician" && staffKind) audience = "technician";
    else continue;

    const pref = prefs.get(profile.id);
    const push = pref ? pref.push : true;
    const inApp = pref ? pref.in_app : true;
    if (!push && !inApp) continue;

    out.push({ userId: profile.id, audience, push });
  }
  return out;
}

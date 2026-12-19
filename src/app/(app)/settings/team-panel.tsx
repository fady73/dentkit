import Link from "next/link";
import { BarChart3, ShieldCheck } from "lucide-react";
import { Banner, Pill, buttonClass, tdClass, thClass, trClass } from "@/components/ui";
import { ConfirmButton, ConfirmDelete } from "@/components/confirm-delete";
import { CreateTechnicianForm, InviteLinkButton, TechnicianPasswordButton } from "@/components/team-forms";
import { requireOwner } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { hasAdminKey } from "@/lib/supabase/admin";
import { activeUsersCount, getLabAccess } from "@/lib/plan-access";
import { getLimit } from "@/lib/plans";
import { memberPerms, type TeamMember } from "@/lib/team-service";
import { PERM_KEYS, PERM_LABELS } from "@/lib/team-perms";
import type { TeamFlash } from "@/lib/team-ui";
import {
  activateTechnician,
  removeTechnician,
  revokeInviteLink,
  suspendTechnician,
  updateTechnicianPerms,
} from "../users/actions";

const FLASH: Record<TeamFlash, { tone: "ok" | "warn"; text: string }> = {
  suspended: { tone: "ok", text: "اتوقف الفني واتفصل من كل أجهزته، وطلباته المفتوحة رجعت «مش متسندة» عشان توزّعها." },
  suspended_warn: { tone: "warn", text: "اتوقف الفني ومش هيشوف أي بيانات، بس ما قدرناش نفصل جلساته القديمة بالكامل." },
  activated: { tone: "ok", text: "اتفعّل الفني. يقدر يدخل بنفس الإيميل والباسورد." },
  deleted: { tone: "ok", text: "اتمسح الفني، وطلباته المفتوحة رجعت «مش متسندة»." },
  archived: {
    tone: "ok",
    text: "الفني ليه سجلات في المعمل، فاتوقف واتشال من القايمة بدل ما يتمسح. اسمه بيفضل على السجلات القديمة، والإيميل بتاعه اتحرر.",
  },
  limit: { tone: "warn", text: "وصلت لحد المستخدمين." },
  rate: { tone: "warn", text: "عملت محاولات كتير. جرّب تاني بعد شوية." },
  forbidden: { tone: "warn", text: "إدارة الفريق لصاحب المعمل بس." },
  not_found: { tone: "warn", text: "الفني مش موجود في معملك." },
  perms: { tone: "ok", text: "اتحفظت الصلاحيات، وبتشتغل من أول طلب جاي للفني." },
  invite_revoked: { tone: "ok", text: "اتلغى لينك الدعوة ومحدش هيقدر يستخدمه." },
  failed: { tone: "warn", text: "ما قدرناش ننفّذ العملية. جرّب تاني." },
};

type InviteRow = { id: string; created_at: string; expires_at: string };

function lastSeen(value: string | null | undefined): string {
  if (!value) return "لسه ما دخلش";
  return new Date(value).toLocaleString("ar-EG", { timeZone: "Africa/Cairo", dateStyle: "medium", timeStyle: "short" });
}

function shortDate(value: string): string {
  return new Date(value).toLocaleDateString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long" });
}

export async function TeamPanel({ flash }: { flash?: TeamFlash }) {
  const ctx = await requireOwner();
  const supabase = await createClient();
  const nowIso = new Date().toISOString();
  const [membersResult, access, used, invitesResult] = await Promise.all([
    supabase.rpc("team_members"),
    getLabAccess(ctx.lab.id),
    activeUsersCount(supabase),
    // الدعوات الشغّالة (migration 057). لو الجدول مش موجود القايمة بتفضل فاضية
    supabase
      .from("team_invites")
      .select("id, created_at, expires_at")
      .is("used_at", null)
      .is("revoked_at", null)
      .gt("expires_at", nowIso)
      .order("created_at", { ascending: false }),
  ]);

  // لو migration 039 لسه ما اتنفذتش، بنقرا القايمة العادية (من غير آخر دخول)
  let users: TeamMember[];
  if (membersResult.error) {
    const { data } = await supabase.from("profiles").select("id, full_name, email, role, active").order("created_at");
    users = (data ?? []) as TeamMember[];
  } else {
    users = (membersResult.data ?? []) as TeamMember[];
  }
  const invites = (invitesResult.error ? [] : (invitesResult.data ?? [])) as InviteRow[];
  const permsReady = !membersResult.error && users.some((user) => "can_create_orders" in user);

  // باقة واحدة: الحد ثابت ومفيش ترقية
  const limit = getLimit(access, "users");
  const full = limit !== null && used >= limit;
  const limitText =
    limit === null ? "" : `وصلت للحد: ${limit} ${limit === 1 ? "مستخدم" : "مستخدمين"} (شامل صاحب المعمل). وقّف أو امسح فني عشان تضيف غيره.`;

  const notice = flash ? FLASH[flash] : null;

  return (
    <div className="flex flex-col gap-5 p-6">
      {!hasAdminKey() ? (
        <Banner tone="warn">إضافة فني محتاجة إعداد على السيرفر (مفتاح الخدمة). كلّم الدعم.</Banner>
      ) : null}

      {notice ? <Banner tone={notice.tone}>{flash === "limit" && limitText ? limitText : notice.text}</Banner> : null}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-h-f1f3ff/60 px-4 py-3">
        <p className="text-sm text-h-3e4948">
          {limit === null ? `${used} مستخدمين شغّالين` : `${used} من ${limit} مستخدمين شغّالين (شامل صاحب المعمل)`}
        </p>
        <Link href="/team" className={buttonClass("secondary", "sm")}>
          <BarChart3 size={16} />
          شغل الفريق
        </Link>
      </div>

      {full ? (
        <Banner tone="warn">{limitText}</Banner>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-line p-5">
            <h2 className="mb-1 text-base font-semibold">ادعي فني بلينك</h2>
            <p className="mb-4 text-[13px] leading-6 text-muted">
              الأسهل: ابعتله لينك على واتساب، وهو يكتب اسمه وإيميله وباسورده بنفسه. اللينك لمرة واحدة.
            </p>
            <InviteLinkButton labName={ctx.lab.name} disabled={!hasAdminKey()} />
          </div>
          <div className="rounded-xl border border-line p-5">
            <h2 className="mb-1 text-base font-semibold">أو اعمل حسابه بنفسك</h2>
            <p className="mb-4 text-[13px] text-muted">
              الفني بيدخل من صفحة الدخول العادية، وبيشوف الطلبات وحالتها والأسنان والملاحظات بس، من غير أسعار أو فلوس.
            </p>
            <CreateTechnicianForm labName={ctx.lab.name} upgradeHref={null} />
          </div>
        </div>
      )}

      {invites.length ? (
        <div className="rounded-xl border border-line">
          <p className="border-b border-line px-4 py-3 text-sm font-medium">لينكات دعوة لسه ما اتستخدمتش</p>
          <ul className="divide-y divide-line">
            {invites.map((invite) => (
              <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]">
                <span className="text-muted">
                  اتعمل {shortDate(invite.created_at)} · صالح لحد {shortDate(invite.expires_at)}
                </span>
                <form action={revokeInviteLink}>
                  <input type="hidden" name="invite_id" value={invite.id} />
                  <button className={buttonClass("ghost", "sm")}>إلغاء اللينك</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="table-cards w-full border-collapse">
          <thead>
            <tr>
              <th className={thClass}>الاسم</th>
              <th className={thClass}>الإيميل</th>
              <th className={thClass}>الحالة</th>
              <th className={thClass}>آخر دخول</th>
              <th className={thClass} />
            </tr>
          </thead>
          <tbody>
            {users.map((user) => {
              const self = user.id === ctx.userId;
              const isOwner = user.role === "owner";
              const perms = memberPerms(user);
              const limited = PERM_KEYS.filter((key) => !perms[key]);
              return (
                <tr key={user.id} className={trClass}>
                  <td className={`${tdClass} font-medium`}>
                    {user.full_name}
                    <span className="ms-2 text-[13px] text-muted">{self ? "(أنت)" : isOwner ? "(صاحب المعمل)" : ""}</span>
                    {!isOwner && limited.length ? (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {limited.map((key) => (
                          <Pill key={key} tone="amber">
                            {PERM_LABELS[key].off}
                          </Pill>
                        ))}
                      </span>
                    ) : null}
                  </td>
                  <td className={tdClass} dir="ltr" style={{ textAlign: "right" }}>
                    {user.email ?? "—"}
                  </td>
                  <td className={tdClass}>
                    <Pill tone={user.active ? "green" : "gray"}>{user.active ? "نشط" : "موقوف"}</Pill>
                  </td>
                  <td className={`${tdClass} text-[13px] text-muted`}>{lastSeen(user.last_sign_in_at)}</td>
                  <td className={tdClass}>
                    {isOwner ? null : (
                      <div className="flex flex-wrap justify-end gap-2">
                        {permsReady ? (
                          <details className="group relative">
                            <summary className={`${buttonClass("secondary", "sm")} cursor-pointer list-none`}>
                              <ShieldCheck size={16} />
                              الصلاحيات
                            </summary>
                            <form
                              action={updateTechnicianPerms}
                              className="absolute end-0 z-20 mt-2 flex w-72 flex-col gap-3 rounded-xl border border-line bg-h-ffffff p-4 text-start shadow-lg"
                            >
                              <input type="hidden" name="user_id" value={user.id} />
                              <p className="text-[13px] font-medium">صلاحيات {user.full_name}</p>
                              {(
                                [
                                  ["create_orders", "createOrders"],
                                  ["change_status", "changeStatus"],
                                  ["all_orders", "allOrders"],
                                ] as const
                              ).map(([name, key]) => (
                                <label key={name} className="flex items-start gap-2 text-sm">
                                  <input type="checkbox" name={name} defaultChecked={perms[key]} className="mt-1 accent-brand" />
                                  <span>
                                    {PERM_LABELS[key].title}
                                    {key === "allOrders" ? (
                                      <span className="block text-[12px] text-muted">لو اتشالت: بيشوف الطلبات المسندة له بس</span>
                                    ) : null}
                                  </span>
                                </label>
                              ))}
                              <p className="text-[12px] leading-5 text-muted">الأسعار والفلوس مقفولة على الفني دايمًا.</p>
                              <button className={buttonClass("primary", "sm")}>حفظ</button>
                            </form>
                          </details>
                        ) : null}
                        <TechnicianPasswordButton
                          userId={user.id}
                          fullName={user.full_name}
                          email={user.email ?? ""}
                          labName={ctx.lab.name}
                        />
                        <form action={user.active ? suspendTechnician : activateTechnician}>
                          <input type="hidden" name="user_id" value={user.id} />
                          {user.active ? (
                            <ConfirmButton
                              title={`إيقاف الفني ${user.full_name}؟`}
                              description="هيتفصل من كل أجهزته فورًا ومش هيقدر يدخل لحد ما تفعّله تاني. طلباته المفتوحة هترجع «مش متسندة» عشان توزّعها، وسجلاته بتفضل زي ما هي."
                              confirmLabel="نعم، أوقفه"
                              className={buttonClass("danger", "sm")}
                            >
                              إيقاف
                            </ConfirmButton>
                          ) : (
                            <button className={buttonClass("secondary", "sm")}>تفعيل</button>
                          )}
                        </form>
                        <ConfirmDelete
                          action={removeTechnician}
                          fields={{ user_id: user.id }}
                          triggerLabel="مسح"
                          title={`مسح الفني ${user.full_name}؟`}
                          description="هيتفصل من كل أجهزته ومش هيقدر يدخل تاني، وطلباته المفتوحة هترجع «مش متسندة». لو ليه سجلات في المعمل هيتوقف ويتشال من القايمة، واسمه يفضل على السجلات القديمة."
                          confirmLabel="نعم، امسح"
                        />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

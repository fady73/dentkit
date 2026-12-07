import { Banner, Pill, buttonClass, tdClass, thClass, trClass } from "@/components/ui";
import { ConfirmButton, ConfirmDelete } from "@/components/confirm-delete";
import { CreateTechnicianForm, TechnicianPasswordButton } from "@/components/team-forms";
import { requireOwner } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { hasAdminKey } from "@/lib/supabase/admin";
import { activeUsersCount, getLabAccess } from "@/lib/plan-access";
import { getLimit, nextPlanWithMoreOf, planName, purchasablePlan } from "@/lib/plans";
import { upgradeLink } from "@/lib/plan-upgrade";
import { UpgradeLink } from "@/components/upgrade-link";
import type { TeamMember } from "@/lib/team-service";
import type { TeamFlash } from "@/lib/team-ui";
import { activateTechnician, removeTechnician, suspendTechnician } from "../users/actions";

const FLASH: Record<TeamFlash, { tone: "ok" | "warn"; text: string }> = {
  suspended: { tone: "ok", text: "اتوقف الفني واتفصل من كل أجهزته." },
  suspended_warn: { tone: "warn", text: "اتوقف الفني ومش هيشوف أي بيانات، بس ما قدرناش نفصل جلساته القديمة بالكامل." },
  activated: { tone: "ok", text: "اتفعّل الفني. يقدر يدخل بنفس الإيميل والباسورد." },
  deleted: { tone: "ok", text: "اتمسح الفني." },
  archived: {
    tone: "ok",
    text: "الفني ليه سجلات في المعمل، فاتوقف واتشال من القايمة بدل ما يتمسح. اسمه بيفضل على السجلات القديمة، والإيميل بتاعه اتحرر.",
  },
  limit: { tone: "warn", text: "وصلت لحد المستخدمين في باقتك." },
  rate: { tone: "warn", text: "عملت محاولات كتير. جرّب تاني بعد شوية." },
  forbidden: { tone: "warn", text: "إدارة الفريق لصاحب المعمل بس." },
  not_found: { tone: "warn", text: "الفني مش موجود في معملك." },
  failed: { tone: "warn", text: "ما قدرناش ننفّذ العملية. جرّب تاني." },
};

function lastSeen(value: string | null | undefined): string {
  if (!value) return "لسه ما دخلش";
  return new Date(value).toLocaleString("ar-EG", { timeZone: "Africa/Cairo", dateStyle: "medium", timeStyle: "short" });
}

export async function TeamPanel({ flash }: { flash?: TeamFlash }) {
  const ctx = await requireOwner();
  const supabase = await createClient();
  const [membersResult, access, used] = await Promise.all([
    supabase.rpc("team_members"),
    getLabAccess(ctx.lab.id),
    activeUsersCount(supabase),
  ]);

  // لو migration 039 لسه ما اتنفذتش، بنقرا القايمة العادية (من غير آخر دخول)
  let users: TeamMember[];
  if (membersResult.error) {
    const { data } = await supabase.from("profiles").select("id, full_name, email, role, active").order("created_at");
    users = (data ?? []) as TeamMember[];
  } else {
    users = (membersResult.data ?? []) as TeamMember[];
  }

  const limit = getLimit(access, "users");
  const full = limit !== null && used >= limit;
  const nextUsersPlan = nextPlanWithMoreOf(access, "users");
  const upgradeTarget = nextUsersPlan ? purchasablePlan(nextUsersPlan) : null;
  const upgradeHref = upgradeTarget
    ? upgradeLink({ labName: ctx.lab.name, current: access.plan, target: upgradeTarget, feature: "technician_roles" })
    : null;
  const limitText = `وصلت للحد (${limit ?? 0} ${limit === 1 ? "مستخدم" : "مستخدمين"}) في باقة ${planName(access.plan)}.`;

  const notice = flash ? FLASH[flash] : null;

  return (
    <div className="flex flex-col gap-5 p-6">
      {!hasAdminKey() ? (
        <Banner tone="warn">إضافة فني محتاجة إعداد على السيرفر (مفتاح الخدمة). كلّم الدعم.</Banner>
      ) : null}

      {notice ? (
        <Banner tone={notice.tone}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{flash === "limit" ? limitText : notice.text}</span>
            {flash === "limit" && upgradeHref ? (
              <UpgradeLink href={upgradeHref} className={buttonClass("primary", "sm")}>
                رقّي الآن
              </UpgradeLink>
            ) : null}
          </div>
        </Banner>
      ) : null}

      {full ? (
        <Banner tone="warn">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              {limitText} ({used} من {limit}، شامل المالك).
              {upgradeTarget ? ` إضافة فنيين أكتر متاحة في باقة ${planName(upgradeTarget)}.` : ""}
            </span>
            {upgradeHref ? (
              <UpgradeLink href={upgradeHref} className={buttonClass("primary", "sm")}>
                رقّي الآن
              </UpgradeLink>
            ) : null}
          </div>
        </Banner>
      ) : (
        <div className="rounded-xl border border-line p-5">
          <h2 className="mb-1 text-base font-semibold">إضافة فني</h2>
          <p className="mb-4 text-[13px] text-muted">
            الفني بيدخل من صفحة الدخول العادية، وبيشوف الطلبات وحالتها والأسنان والملاحظات بس، من غير أسعار أو فلوس.
          </p>
          <CreateTechnicianForm labName={ctx.lab.name} upgradeHref={upgradeHref} />
        </div>
      )}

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
              return (
                <tr key={user.id} className={trClass}>
                  <td className={`${tdClass} font-medium`}>
                    {user.full_name}
                    <span className="ms-2 text-[13px] text-muted">{self ? "(أنت)" : isOwner ? "(صاحب المعمل)" : ""}</span>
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
                              description="هيتفصل من كل أجهزته فورًا ومش هيقدر يدخل لحد ما تفعّله تاني. سجلاته وشغله بيفضلوا زي ما هم."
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
                          description="هيتفصل من كل أجهزته ومش هيقدر يدخل تاني. لو ليه سجلات في المعمل هيتوقف ويتشال من القايمة، واسمه يفضل على السجلات القديمة."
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

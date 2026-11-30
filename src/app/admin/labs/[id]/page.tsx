import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Banner, Card, Pill, buttonClass, inputClass, textareaClass } from "@/components/ui";
import { ConfirmButton, ConfirmDelete } from "@/components/confirm-delete";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { AUDIT_LABELS } from "@/lib/audit";
import { cairoToday, formatDateAr } from "@/lib/domain/dates";
import { PLANS, effectivePlan, getLimit, normalizePlanKey, planName, type PlanKey } from "@/lib/plans";
import {
  activateLab,
  activatePlan,
  changeLabOwner,
  downgradeToTrial,
  openSupportView,
  setUserPassword,
  suspendLab,
} from "../../actions";

export const metadata = { title: "إدارة معمل | أدمن المنصة" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const selectClass = `${inputClass} w-auto`;

type LabRow = {
  id: string;
  name: string;
  city: string | null;
  phone: string | null;
  created_at: string;
  plan?: string;
  plan_expires_at?: string | null;
  plan_started_at?: string | null;
  plan_cancel_requested_at?: string | null;
  suspended_at?: string | null;
  suspended_reason?: string | null;
};

type AuditRow = {
  id: string;
  actor_email: string | null;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
};

const ERRORS: Record<string, string> = {
  audit: "ما قدرناش نسجّل العملية في سجل المراجعة، فمحصلش تغيير.",
  reason: "اكتب سبب الإيقاف (5 حروف على الأقل).",
  support_reason: "اكتب سبب فتح المعمل للدعم الفني (10 حروف على الأقل).",
  suspend: "ما قدرناش نوقف المعمل. جرّب تاني.",
  owner_reason: "اكتب سبب نقل الملكية (10 حروف على الأقل).",
  owner: "ما قدرناش ننقل الملكية. اختار فني شغّال من نفس المعمل وجرّب تاني.",
};

export default async function AdminLabPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pw?: string; err?: string; owner?: string }>;
}) {
  const { id } = await params;
  const { pw, err, owner: ownerChanged } = await searchParams;
  if (!UUID.test(id)) notFound();
  const { db } = await requirePlatformAdmin();

  let labResult: { data: unknown; error: unknown } = await db
    .from("labs")
    .select("id, name, city, phone, created_at, plan, plan_expires_at, plan_started_at, plan_cancel_requested_at, suspended_at, suspended_reason")
    .eq("id", id)
    .maybeSingle();
  if (labResult.error) {
    labResult = await db
      .from("labs")
      .select("id, name, city, phone, created_at, plan, plan_expires_at, plan_started_at, plan_cancel_requested_at")
      .eq("id", id)
      .maybeSingle();
  }
  const lab = labResult.data as LabRow | null;
  if (!lab) notFound();

  // الفنيين المؤرشفين (اتمسحوا وليهم سجلات) مش بيظهروا. لو migration 039 لسه ما اتنفذتش بنقرا من غير الفلتر.
  let teamResult: { data: unknown; error: unknown } = await db
    .from("profiles")
    .select("id, full_name, email, role, active")
    .eq("lab_id", id)
    .is("archived_at", null)
    .order("role", { ascending: false });
  if (teamResult.error) {
    teamResult = await db
      .from("profiles")
      .select("id, full_name, email, role, active")
      .eq("lab_id", id)
      .order("role", { ascending: false });
  }
  const team = (teamResult.data ?? []) as { id: string; full_name: string; email: string | null; role: string; active: boolean }[];

  const [statsResult, { data: audits }] = await Promise.all([
    db.rpc("platform_lab_stats"),
    db
      .from("audit_log")
      .select("id, actor_email, action, details, created_at")
      .eq("lab_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const stat = ((statsResult.data ?? []) as { lab_id: string; orders_cycle: number; orders_total: number; active_users: number }[]).find(
    (row) => row.lab_id === id,
  );
  const owner = (team ?? []).find((member) => member.role === "owner" && member.active);

  const bookedPlan: PlanKey = normalizePlanKey(lab.plan) ?? "trial";
  const effective = effectivePlan(bookedPlan, lab.plan_expires_at ?? null, cairoToday());
  const ordersLimit = getLimit(effective, "orders_per_month");
  const usersLimit = getLimit(effective, "users");

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-brand">
        <ArrowRight size={16} className="rtl-flip" />
        كل المعامل
      </Link>

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{lab.name}</h1>
        {lab.suspended_at ? <Pill tone="red">موقوف</Pill> : <Pill tone="green">شغّال</Pill>}
        <Pill tone={bookedPlan === "trial" ? "gray" : effective.expired ? "red" : "blue"}>
          {planName(bookedPlan)}
          {effective.expired ? " (منتهي)" : ""}
        </Pill>
      </div>

      {err && ERRORS[err] ? <Banner tone="warn">{ERRORS[err]}</Banner> : null}
      {pw === "ok" ? <Banner tone="ok">اتغيّرت كلمة المرور. ابعتها لصاحب المعمل وخليه يغيّرها بعد الدخول.</Banner> : null}
      {ownerChanged === "ok" ? <Banner tone="ok">اتنقلت ملكية المعمل واتسجّلت في سجل المراجعة.</Banner> : null}
      {pw === "short" ? <Banner tone="warn">كلمة المرور لازم تكون 8 حروف على الأقل.</Banner> : null}
      {pw === "err" ? <Banner tone="warn">ما قدرناش نغيّر كلمة المرور. جرّب تاني.</Banner> : null}
      {lab.suspended_at ? (
        <Banner tone="danger">
          المعمل موقوف من {formatDateAr(lab.suspended_at.slice(0, 10))}
          {lab.suspended_reason ? `: ${lab.suspended_reason}` : ""}
        </Banner>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "طلبات الفترة", value: stat ? `${stat.orders_cycle}${ordersLimit !== null ? ` من ${ordersLimit}` : ""}` : "—" },
          { label: "كل الطلبات", value: stat ? String(stat.orders_total) : "—" },
          { label: "المستخدمين الشغّالين", value: stat ? `${stat.active_users}${usersLimit !== null ? ` من ${usersLimit}` : ""}` : "—" },
          { label: "تاريخ التسجيل", value: formatDateAr(new Date(lab.created_at).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" })) },
        ].map((item) => (
          <Card key={item.label} className="border-transparent p-5">
            <p className="text-[13px] text-muted">{item.label}</p>
            <p className="mt-1 text-2xl font-semibold">{item.value}</p>
          </Card>
        ))}
      </div>

      <Card className="border-transparent p-6">
        <h2 className="text-base font-semibold">الباقة والاشتراك</h2>
        <p className="mt-1 text-[13px] text-muted">
          {bookedPlan === "trial"
            ? "على باقة التجربة."
            : `${planName(bookedPlan)}${lab.plan_expires_at ? ` لحد ${formatDateAr(lab.plan_expires_at)}` : " من غير تاريخ انتهاء"}${
                lab.plan_cancel_requested_at ? " · طلب إلغاء التجديد" : ""
              }`}
        </p>
        <form action={activatePlan} className="mt-4 flex flex-wrap items-center gap-2">
          <input type="hidden" name="lab_id" value={lab.id} />
          <select name="plan" defaultValue={bookedPlan === "trial" ? "basic" : bookedPlan} className={selectClass}>
            {PLANS.filter((p) => p.key !== "trial").map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </select>
          <select name="months" defaultValue="1" className={selectClass}>
            <option value="1">شهر</option>
            <option value="3">3 شهور</option>
            <option value="6">6 شهور</option>
            <option value="12">سنة</option>
          </select>
          <button className={buttonClass("primary", "sm")}>تفعيل / تمديد</button>
        </form>
        {bookedPlan !== "trial" ? (
          <div className="mt-4">
            <ConfirmDelete
              action={downgradeToTrial}
              fields={{ lab_id: lab.id }}
              triggerLabel="رجوع لباقة التجربة"
              title={`رجوع ${lab.name} لباقة التجربة؟`}
              description="الباقة والتواريخ هتتمسح والمعمل هيتطبق عليه حدود التجربة على طول."
              confirmLabel="نعم، رجّعه"
            />
          </div>
        ) : null}
      </Card>

      <Card className="border-transparent p-6">
        <h2 className="text-base font-semibold">إيقاف / تفعيل المعمل</h2>
        {lab.suspended_at ? (
          <form action={activateLab} className="mt-4">
            <input type="hidden" name="lab_id" value={lab.id} />
            <button className={buttonClass("primary")}>تفعيل المعمل</button>
          </form>
        ) : (
          <form action={suspendLab} className="mt-4 flex flex-wrap items-start gap-2">
            <input type="hidden" name="lab_id" value={lab.id} />
            <input
              name="reason"
              required
              minLength={5}
              maxLength={300}
              placeholder="سبب الإيقاف"
              className={`${inputClass} w-72`}
            />
            <ConfirmButton
              title={`إيقاف ${lab.name}؟`}
              description="المعمل مش هيقدر يدخل ولا يضيف طلبات، ولينكات الدكاترة بتاعته هتقف لحد ما تفعّله. بياناته بتفضل محفوظة."
              confirmLabel="نعم، أوقف المعمل"
              className={buttonClass("danger")}
            >
              إيقاف المعمل
            </ConfirmButton>
          </form>
        )}
        <p className="mt-3 text-[13px] text-muted">
          المعمل الموقوف مبيدخلش، ولينكات الدكاترة بتقف، وماينفعش يضيف طلبات. بياناته بتفضل محفوظة.
        </p>
      </Card>

      <Card className="border-transparent p-6">
        <h2 className="text-base font-semibold">الفريق</h2>
        <ul className="mt-3 divide-y divide-line text-sm">
          {(team ?? []).map((member) => (
            <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span>
                <span className="font-medium">{member.full_name}</span>
                <span className="ms-2 text-[12px] text-muted">
                  {member.role === "owner" ? "صاحب المعمل" : "فني"}
                  {member.email ? ` · ${member.email}` : ""}
                  {member.active ? "" : " · متوقف"}
                </span>
              </span>
              {member.id === owner?.id ? (
                <form action={setUserPassword} className="flex items-center gap-2">
                  <input type="hidden" name="user_id" value={member.id} />
                  <input
                    name="password"
                    type="text"
                    minLength={8}
                    required
                    placeholder="كلمة مرور جديدة"
                    autoComplete="off"
                    dir="ltr"
                    className={`${inputClass} w-44`}
                  />
                  <ConfirmButton
                    title={`تغيير كلمة مرور ${member.full_name}؟`}
                    description="كلمة المرور الحالية هتتلغي فورًا، ولازم تبلّغه بالجديدة. العملية بتتسجّل في سجل المراجعة من غير كلمة المرور."
                    confirmLabel="نعم، غيّرها"
                    className={buttonClass("secondary", "sm")}
                  >
                    تغيير
                  </ConfirmButton>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>

      <Card className="border-transparent p-6">
        <h2 className="text-base font-semibold">نقل ملكية المعمل</h2>
        <p className="mt-1 text-[13px] leading-6 text-muted">
          المعمل له مالك واحد، وتغييره من هنا بس. المالك الحالي بيبقى فني، والفني اللي تختاره بيبقى المالك. لازم سبب وبيتسجّل في سجل المراجعة.
        </p>
        {(team ?? []).some((member) => member.role === "technician" && member.active) ? (
          <form action={changeLabOwner} className="mt-4 flex flex-col gap-2 sm:max-w-xl">
            <input type="hidden" name="lab_id" value={lab.id} />
            <select name="new_owner_id" required defaultValue="" className={selectClass}>
              <option value="" disabled>
                اختار الفني اللي هيبقى المالك
              </option>
              {(team ?? [])
                .filter((member) => member.role === "technician" && member.active)
                .map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.full_name}
                    {member.email ? ` (${member.email})` : ""}
                  </option>
                ))}
            </select>
            <input name="reason" required minLength={10} maxLength={300} placeholder="سبب النقل" className={inputClass} />
            <div>
              <ConfirmButton
                title={`نقل ملكية ${lab.name}؟`}
                description="المالك الحالي هيبقى فني، والفني اللي اخترته هيبقى المالك بكل صلاحياته (الفلوس والأسعار والفريق). العملية بتتسجّل في سجل المراجعة."
                confirmLabel="نعم، انقل الملكية"
                className={buttonClass("danger")}
              >
                نقل الملكية
              </ConfirmButton>
            </div>
          </form>
        ) : (
          <p className="mt-3 text-sm text-muted">مفيش فني شغّال في المعمل ينفع يبقى مالك.</p>
        )}
      </Card>

      <Card className="border-transparent p-6">
        <h2 className="text-base font-semibold">فتح المعمل للدعم الفني</h2>
        <p className="mt-1 text-[13px] leading-6 text-muted">
          بيعرض الطلبات والدكاترة للقراءة بس (من غير أسعار). لازم سبب، وكل فتح بيتسجّل في سجل المراجعة.
        </p>
        <form action={openSupportView} className="mt-4 flex flex-col gap-2 sm:max-w-xl">
          <input type="hidden" name="lab_id" value={lab.id} />
          <textarea
            name="reason"
            required
            minLength={10}
            maxLength={300}
            rows={2}
            placeholder="سبب الفتح (مثلاً: صاحب المعمل بلّغ إن طلب مش بيظهر، تذكرة رقم ...)"
            className={textareaClass}
          />
          <div>
            <button className={buttonClass("secondary")}>فتح للدعم الفني</button>
          </div>
        </form>
      </Card>

      <Card className="border-transparent p-6">
        <h2 className="text-base font-semibold">آخر العمليات على المعمل</h2>
        {(audits ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-muted">مفيش عمليات لسه.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line text-sm">
            {((audits ?? []) as AuditRow[]).map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  <span className="font-medium">{AUDIT_LABELS[entry.action] ?? entry.action}</span>
                  <span className="ms-2 text-[12px] text-muted" dir="ltr">
                    {entry.actor_email}
                  </span>
                </span>
                <span className="text-[12px] text-muted">
                  {new Date(entry.created_at).toLocaleString("ar-EG", { timeZone: "Africa/Cairo" })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

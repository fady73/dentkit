import Link from "next/link";
import { Building2, ClipboardList, Phone, Wallet } from "lucide-react";
import { Card, EmptyState, PageHeader, Pill, tdClass, thClass, trClass } from "@/components/ui";
import { NewDoctorModal } from "@/components/new-doctor-modal";
import { CopyLinkButton } from "@/components/copy-link-button";
import { getAppUrl } from "@/lib/origin";
import { DoctorSearch } from "@/components/doctor-search";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { loadDoctorBalances } from "@/lib/balances";
import { amountDue, creditOf, formatBalance } from "@/lib/domain/balance";
import { formatEGP } from "@/lib/domain/billing";
import { cairoToday, formatRelativeDay } from "@/lib/domain/dates";
import { formatPhone } from "@/lib/domain/phone";
import { seesMoney } from "@/lib/domain/status";
import { listDoctorDirectory } from "@/lib/doctor-directory";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

export const metadata = { title: "الدكاترة | DentKit" };

// ألوان الأفاتار بتتوزع بالتبادل زي تصميم Stitch
const AVATAR_TONES = [
  "bg-h-e6f4f3 text-brand",
  "bg-h-c3e7e4 text-h-2c4c4b",
  "bg-h-eff4ff text-info",
  "bg-h-fffaeb text-warn",
  "bg-h-f2f4f7 text-h-475467",
];

const RING_RADIUS = 15;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export default async function DoctorsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await requireSession();
  const { q: rawQ } = await searchParams;
  const q = (rawQ ?? "").trim().toLowerCase();
  const supabase = await createClient();
  const isOwner = seesMoney(ctx.role);
  const today = cairoToday();

  type DoctorRow = { id: string; name: string; clinic: string | null; phone: string; portal_token?: string | null };
  // لينك الدكتور للمالك بس (الفني ما بيشوفش التوكن). لو عمود portal_token مش موجود (027) بنرجع للقايمة من غيره.
  const ownerDoctors = async (): Promise<DoctorRow[]> => {
    const withLink = await supabase.from("doctors").select("id, name, clinic, phone, portal_token").order("name");
    if (!withLink.error) return (withLink.data ?? []) as DoctorRow[];
    const plain = await supabase.from("doctors").select("id, name, clinic, phone").order("name");
    return (plain.data ?? []) as DoctorRow[];
  };
  const [doctors, { data: orders }, origin] = await Promise.all([
    isOwner
      ? ownerDoctors()
      : listDoctorDirectory(supabase).then((rows) => rows.map((d): DoctorRow => ({ ...d, clinic: null, phone: "" }))),
    supabase
      .from("orders")
      .select("doctor_id, status, cancelled_at, created_at")
      .order("created_at", { ascending: false })
      .limit(5000),
    isOwner ? getAppUrl() : Promise.resolve(""),
  ]);

  // الأرصدة الكلية لصاحب المعمل بس. الفني مابيحمّلش أي رقم فلوس
  const balances = isOwner ? await loadDoctorBalances(supabase, { labId: ctx.lab.id }) : new Map<string, { balance: number }>();

  const stats: Record<string, { open: number; last: string | null }> = {};
  for (const order of orders ?? []) {
    const entry = (stats[order.doctor_id] ??= { open: 0, last: null });
    if (!entry.last) entry.last = order.created_at;
    if (order.status !== "delivered" && !order.cancelled_at) entry.open += 1;
  }

  const all = doctors;
  const visible = q
    ? all.filter((d) => `${d.name} ${d.clinic ?? ""} ${d.phone}`.toLowerCase().includes(q))
    : all;

  const openTotal = all.reduce((total, d) => total + (stats[d.id]?.open ?? 0), 0);
  const activeDoctors = all.filter((d) => (stats[d.id]?.open ?? 0) > 0).length;
  const totalDue = all.reduce((total, d) => total + amountDue(balances.get(d.id)?.balance ?? 0), 0);
  const totalCredit = all.reduce((total, d) => total + creditOf(balances.get(d.id)?.balance ?? 0), 0);
  const activeRatio = all.length ? activeDoctors / all.length : 0;

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            الدكاترة
            <span className="rounded-full bg-h-e6f4f3 px-2.5 py-0.5 text-[13px] font-medium text-brand">
              {formatCount(all.length, NOUNS.doctor)}
            </span>
          </span>
        }
        actions={
          <>
            <DoctorSearch initial={rawQ ?? ""} />
            {isOwner ? <NewDoctorModal /> : null}
          </>
        }
      />

      <div className={`mb-6 grid gap-4 ${isOwner ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        <Card className="flex items-center justify-between p-5">
          <div className="flex flex-col gap-1">
            <span className="text-[13px] text-muted">إجمالي الطلبات المفتوحة</span>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-semibold">{openTotal}</span>
              <span className="text-[13px] text-brand">حالات نشطة</span>
            </div>
          </div>
          <span className="flex size-11 items-center justify-center rounded-lg bg-h-e6f4f3 text-brand">
            <ClipboardList size={22} />
          </span>
        </Card>

        {isOwner ? (
          <Card className="flex items-center justify-between p-5">
            <div className="flex flex-col gap-1">
              <span className="text-[13px] text-muted">إجمالي المستحق على الدكاترة</span>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-semibold">{formatEGP(totalDue)}</span>
                {totalCredit > 0 ? <span className="text-[13px] text-ok">وأرصدة لهم {formatEGP(totalCredit)}</span> : null}
              </div>
            </div>
            <span className="flex size-11 items-center justify-center rounded-lg bg-h-eff4ff text-info">
              <Wallet size={22} />
            </span>
          </Card>
        ) : null}

        <Card className="flex items-center justify-between p-5">
          <div className="flex flex-col gap-1">
            <span className="text-[13px] text-muted">الدكاترة اللي اشتغلوا الشهر ده</span>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-semibold">{activeDoctors}</span>
              <span className="text-[13px] text-muted">من أصل {all.length}</span>
            </div>
          </div>
          <svg viewBox="0 0 36 36" className="size-12 text-brand" aria-hidden="true">
            <circle cx="18" cy="18" r={RING_RADIUS} fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth="3.5" />
            <circle
              cx="18"
              cy="18"
              r={RING_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={RING_CIRCUMFERENCE * (1 - activeRatio)}
              transform="rotate(-90 18 18)"
            />
          </svg>
        </Card>
      </div>

      <Card className="overflow-hidden">
        {visible.length ? (
          <div className="overflow-x-auto">
            <table className="table-cards w-full border-collapse">
              <thead>
                <tr>
                  <th className={thClass}>الدكتور</th>
                  {isOwner ? <th className={thClass}>العيادة</th> : null}
                  {isOwner ? <th className={thClass}>الموبايل</th> : null}
                  <th className={thClass}>عدد الطلبات المفتوحة</th>
                  {isOwner ? <th className={thClass}>الرصيد</th> : null}
                  <th className={thClass}>آخر طلب</th>
                  {isOwner ? <th className={thClass}>لينك الدكتور</th> : null}
                </tr>
              </thead>
              <tbody>
                {visible.map((doctor, index) => {
                  const stat = stats[doctor.id];
                  const initial = doctor.name.replace(/^د\.?\s*/, "").charAt(0) || "د";
                  const tone = AVATAR_TONES[index % AVATAR_TONES.length];
                  return (
                    <tr key={doctor.id} className={`${trClass} relative`}>
                      <td className={tdClass}>
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex size-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold ${tone}`}
                          >
                            {initial}
                          </span>
                          <Link href={`/doctors/${doctor.id}`} className="font-medium after:absolute after:inset-0">
                            {doctor.name}
                          </Link>
                        </div>
                      </td>
                      {isOwner ? (
                        <td className={`${tdClass} text-muted`}>
                          <span className="flex items-center gap-1.5">
                            <Building2 size={16} className="text-h-98a2b3" />
                            {doctor.clinic ?? "—"}
                          </span>
                        </td>
                      ) : null}
                      {isOwner ? (
                        <td className={`${tdClass} text-muted`} dir="ltr" style={{ textAlign: "right" }}>
                          <span className="inline-flex items-center gap-1.5">
                            {formatPhone(doctor.phone)}
                            <Phone size={14} className="text-h-98a2b3" />
                          </span>
                        </td>
                      ) : null}
                      <td className={tdClass}>
                        {stat?.open ? (
                          <Pill tone="teal">{formatCount(stat.open, NOUNS.order)} مفتوح</Pill>
                        ) : (
                          <Pill tone="gray">لا شيء مفتوح</Pill>
                        )}
                      </td>
                      {isOwner ? (
                        <td className={`${tdClass} font-medium ${formatBalance(balances.get(doctor.id)?.balance ?? 0).textClass}`}>
                          {formatBalance(balances.get(doctor.id)?.balance ?? 0).text}
                        </td>
                      ) : null}
                      <td className={`${tdClass} text-muted`}>
                        {stat?.last ? formatRelativeDay(stat.last.slice(0, 10), today) : "—"}
                      </td>
                      {isOwner ? (
                        <td className={tdClass}>
                          {/* فوق رابط الصف (after:absolute) عشان الضغط ينسخ مش يفتح صفحة الدكتور */}
                          <span className="relative z-10 inline-flex">
                            {doctor.portal_token && origin ? (
                              <CopyLinkButton url={`${origin}/d/${doctor.portal_token}`} compact />
                            ) : (
                              <span className="text-[13px] text-muted">—</span>
                            )}
                          </span>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title={q ? "مفيش دكتور بالاسم ده." : "مفيش دكاترة لسه."}
            action={q ? undefined : { href: "/doctors/new", label: "دكتور جديد" }}
          />
        )}
      </Card>
    </>
  );
}

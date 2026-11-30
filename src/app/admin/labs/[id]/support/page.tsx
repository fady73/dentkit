import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight, LifeBuoy } from "lucide-react";
import { Banner, Card, Pill, tdClass, thClass, trClass } from "@/components/ui";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { STATUS_LABELS, isOrderStatus } from "@/lib/domain/status";
import { formatDateAr } from "@/lib/domain/dates";

export const metadata = { title: "دعم فني | أدمن المنصة" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WINDOW_MS = 60 * 60 * 1000;

// عرض قراءة بس للدعم الفني. من غير أي سعر أو مبلغ.
// مفيش وصول من غير سجل "support_view_open" حديث (ساعة) بإسم الأدمن ده ولنفس المعمل.
export default async function SupportViewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ a?: string }>;
}) {
  const { id } = await params;
  const { a } = await searchParams;
  if (!UUID.test(id)) notFound();
  const admin = await requirePlatformAdmin();
  const { db } = admin;
  const back = `/admin/labs/${id}`;

  if (!a || !UUID.test(a)) redirect(`${back}?err=support_reason`);
  const { data: opened } = await db
    .from("audit_log")
    .select("id, details, created_at")
    .eq("id", a)
    .eq("action", "support_view_open")
    .eq("lab_id", id)
    .eq("actor_id", admin.userId)
    .maybeSingle();
  if (!opened || Date.now() - Date.parse(opened.created_at) > WINDOW_MS) redirect(`${back}?err=support_reason`);

  const [{ data: lab }, { data: doctors }, { data: orders }] = await Promise.all([
    db.from("labs").select("name").eq("id", id).maybeSingle(),
    db.from("doctors").select("id, number, name, clinic").eq("lab_id", id).order("number"),
    db
      .from("orders")
      .select("id, number, patient_name, doctor_id, status, due_date, received_on, cancelled_at")
      .eq("lab_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  if (!lab) notFound();
  const doctorName = new Map((doctors ?? []).map((doctor) => [doctor.id, doctor.name as string]));
  const reason = String((opened.details as { reason?: string } | null)?.reason ?? "");

  return (
    <div className="flex flex-col gap-6">
      <Link href={back} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-brand">
        <ArrowRight size={16} className="rtl-flip" />
        رجوع للمعمل
      </Link>

      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-lg bg-h-e9edff text-brand">
          <LifeBuoy size={24} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">دعم فني: {lab.name}</h1>
          <p className="text-[13px] text-muted">قراءة بس · من غير أسعار</p>
        </div>
      </div>

      <Banner tone="warn">الفتح ده متسجّل في سجل المراجعة. السبب: {reason}</Banner>

      <Card className="overflow-x-auto border-transparent">
        <h2 className="px-5 pt-5 text-base font-semibold">آخر 50 طلب</h2>
        <table className="table-cards mt-3 w-full min-w-[720px] text-start">
          <thead>
            <tr>
              <th className={thClass}>رقم</th>
              <th className={thClass}>الدكتور</th>
              <th className={thClass}>المريض</th>
              <th className={thClass}>الحالة</th>
              <th className={thClass}>الاستلام</th>
              <th className={thClass}>التسليم</th>
            </tr>
          </thead>
          <tbody>
            {(orders ?? []).map((order) => (
              <tr key={order.id} className={trClass}>
                <td className={tdClass}>A-{order.number}</td>
                <td className={tdClass}>{doctorName.get(order.doctor_id) ?? "—"}</td>
                <td className={tdClass}>{order.patient_name}</td>
                <td className={tdClass}>
                  {order.cancelled_at ? (
                    <Pill tone="gray">ملغي</Pill>
                  ) : (
                    <Pill tone="blue">{isOrderStatus(order.status) ? STATUS_LABELS[order.status] : order.status}</Pill>
                  )}
                </td>
                <td className={tdClass}>{formatDateAr(order.received_on)}</td>
                <td className={tdClass}>{formatDateAr(order.due_date)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="border-transparent p-6">
        <h2 className="text-base font-semibold">الدكاترة ({(doctors ?? []).length})</h2>
        <ul className="mt-3 divide-y divide-line text-sm">
          {(doctors ?? []).map((doctor) => (
            <li key={doctor.id} className="py-2.5">
              {doctor.number ? `#${doctor.number} ` : ""}
              {doctor.name}
              {doctor.clinic ? <span className="ms-2 text-[12px] text-muted">{doctor.clinic}</span> : null}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

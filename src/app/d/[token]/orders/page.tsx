import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { ORDER_STATUSES, STATUS_LABELS, isOrderStatus, statusIndex } from "@/lib/domain/status";
import { formatDateAr } from "@/lib/domain/dates";
import { loadDoctorOrders, resolveDoctorLink, type DoctorOrderRow } from "@/lib/doctor-link";
import { orderCode } from "@/lib/types";

function StatusLine({ status, awaiting, cancelled }: { status: string; awaiting: boolean; cancelled: boolean }) {
  if (cancelled) return <p className="text-[13px] font-medium text-danger">ملغي</p>;
  if (awaiting) return <p className="text-[13px] font-medium text-warn">مستني تأكيد المعمل</p>;
  const current = isOrderStatus(status) ? statusIndex(status) : 0;
  return (
    <p className="text-[12px] leading-6 text-muted">
      {ORDER_STATUSES.map((step, index) => (
        <span key={step} className={index <= current ? "font-semibold text-brand" : undefined}>
          {STATUS_LABELS[step]}
          {index < ORDER_STATUSES.length - 1 ? " ← " : ""}
        </span>
      ))}
    </p>
  );
}

function OrderCard({
  token,
  order,
  names,
  pickup,
}: {
  token: string;
  order: DoctorOrderRow;
  names: Record<string, string>;
  pickup?: boolean;
}) {
  const awaiting = order.confirmed_at == null && !order.cancelled_at;
  return (
    <li>
      <Link
        href={`/d/${token}/orders/${order.id}`}
        className={
          pickup
            ? "block rounded-2xl border border-ok/40 bg-h-ecfdf3 p-4 shadow-sm"
            : "block rounded-2xl bg-h-ffffff p-4 shadow-sm"
        }
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold">{order.patient_name}</p>
            <p className="text-[13px] text-muted">
              {orderCode(order.number)} · {names[order.procedure_code] ?? order.procedure_code}
            </p>
          </div>
          {pickup ? (
            <span className="rounded-full bg-ok px-2.5 py-1 text-[12px] font-semibold text-white">جاهز للاستلام</span>
          ) : (
            <span className="text-[12px] text-muted">
              {order.status === "delivered"
                ? order.delivered_on
                  ? `اتسلم يوم ${formatDateAr(order.delivered_on)}`
                  : "اتسلم"
                : formatDateAr(order.due_date)}
            </span>
          )}
        </div>
        <div className="mt-2">
          <StatusLine status={order.status} awaiting={awaiting} cancelled={Boolean(order.cancelled_at)} />
        </div>
      </Link>
    </li>
  );
}

function OrderGroups({
  token,
  orders,
  names,
}: {
  token: string;
  orders: DoctorOrderRow[];
  names: Record<string, string>;
}) {
  const ready = orders.filter((order) => order.status === "ready" && !order.cancelled_at);
  const rest = orders.filter((order) => order.status !== "ready" || order.cancelled_at);
  return (
    <div className="flex flex-col gap-4">
      {ready.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-sm font-semibold text-ok">جاهز للاستلام</h2>
          <ul className="flex flex-col gap-3">
            {ready.map((order) => (
              <OrderCard key={order.id} token={token} order={order} names={names} pickup />
            ))}
          </ul>
        </section>
      ) : null}
      {rest.length ? (
        <ul className="flex flex-col gap-3">
          {rest.map((order) => (
            <OrderCard key={order.id} token={token} order={order} names={names} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default async function DoctorOrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { token } = await params;
  const { q } = await searchParams;
  const doctor = await resolveDoctorLink(token);
  if (!doctor) notFound();
  const search = (q ?? "").trim();
  const orders = await loadDoctorOrders(doctor.doctorId, search);
  const admin = createAdminClient();
  const { data: catalog } = await admin.from("work_types").select("code, name").eq("lab_id", doctor.labId);
  const names = Object.fromEntries((catalog ?? []).map((item) => [item.code, item.name]));

  return (
    <div className="flex flex-col gap-3">
      <form className="flex gap-2">
        <input
          name="q"
          defaultValue={search}
          placeholder="دور باسم المريض"
          className="h-11 flex-1 rounded-xl border border-line bg-h-ffffff px-3"
        />
        <button className="h-11 rounded-xl bg-brand px-4 text-sm font-medium text-white">بحث</button>
      </form>
      {orders.length ? (
        <OrderGroups token={token} orders={orders} names={names} />
      ) : (
        <p className="rounded-2xl bg-h-ffffff px-4 py-8 text-center text-sm text-muted">مفيش طلبات بالاسم ده.</p>
      )}
    </div>
  );
}

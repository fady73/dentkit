import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { ToothChart } from "@/components/tooth-chart";
import { ORDER_STATUSES, STATUS_LABELS, isOrderStatus, statusIndex } from "@/lib/domain/status";
import { formatDateAr } from "@/lib/domain/dates";
import { resolveDoctorLink } from "@/lib/doctor-link";
import { hasFeature } from "@/lib/plans";
import { orderCode } from "@/lib/types";

export default async function DoctorOrderPage({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const doctor = await resolveDoctorLink(token);
  if (!doctor) notFound();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("orders")
    .select("id, number, patient_name, procedure_code, teeth, shade, status, due_date, delivered_on, cancelled_at, notes")
    .eq("id", id)
    .eq("doctor_id", doctor.doctorId)
    .maybeSingle();
  if (!order) notFound();

  const extra = await admin.from("orders").select("source, confirmed_at, cancel_reason").eq("id", id).eq("doctor_id", doctor.doctorId).maybeSingle();
  const fromDoctor = !extra.error && extra.data?.source === "doctor";
  const awaiting = !extra.error && fromDoctor && extra.data?.confirmed_at == null && !order.cancelled_at;
  const reason = !extra.error ? (extra.data?.cancel_reason as string | null) : null;
  const { data: catalog } = await admin
    .from("work_types")
    .select("name")
    .eq("lab_id", doctor.labId)
    .eq("code", order.procedure_code)
    .maybeSingle();

  const photos: { name: string; url: string }[] = [];
  if (hasFeature(doctor.access, "doctor_order_details")) {
    const { data: files } = await admin.from("order_files").select("path, name").eq("order_id", id).eq("lab_id", doctor.labId);
    for (const file of files ?? []) {
      if (!file.path.startsWith("dphoto:")) continue;
      const signed = await admin.storage.from("doctor-photos").createSignedUrl(file.path.slice("dphoto:".length), 3600);
      if (signed.data?.signedUrl) photos.push({ name: file.name, url: signed.data.signedUrl });
    }
  }

  const current = isOrderStatus(order.status) ? statusIndex(order.status) : 0;

  return (
    <div className="flex flex-col gap-4">
      <Link href={`/d/${token}/orders`} className="text-sm text-brand">
        رجوع لطلباتي
      </Link>
      <section className="rounded-2xl bg-h-ffffff p-4 shadow-sm">
        <p className="text-xs text-muted">{orderCode(order.number)}</p>
        <h2 className="text-xl font-semibold">{order.patient_name}</h2>
        <p className="mt-1 text-sm text-muted">{catalog?.name ?? order.procedure_code}</p>
        <p className="mt-2 text-sm">التسليم {formatDateAr(order.delivered_on ?? order.due_date)}</p>
        {!order.cancelled_at && order.status === "ready" ? (
          <p className="mt-3 rounded-xl bg-ok px-3 py-2 text-sm font-semibold text-white">جاهز للاستلام</p>
        ) : null}
        {order.cancelled_at ? (
          <p className="mt-3 rounded-xl bg-h-fef3f2 px-3 py-2 text-sm text-danger">
            المعمل لغى الطلب{reason ? `: ${reason}` : "."}
          </p>
        ) : awaiting ? (
          <p className="mt-3 rounded-xl bg-h-fffaeb px-3 py-2 text-sm text-warn">الطلب وصل المعمل ومستني التأكيد.</p>
        ) : hasFeature(doctor.access, "doctor_order_details") ? (
          <ol className="mt-4 flex flex-col gap-2">
            {ORDER_STATUSES.map((step, index) => (
              <li key={step} className={index <= current ? "font-semibold text-brand" : "text-muted"}>
                {index <= current ? "●" : "○"} {STATUS_LABELS[step]}
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-sm text-muted">الحالة: {isOrderStatus(order.status) ? STATUS_LABELS[order.status] : order.status}</p>
        )}
      </section>

      {hasFeature(doctor.access, "doctor_order_details") ? (
        <>
          <ToothChart initial={order.teeth ?? []} />
          {fromDoctor && order.notes ? (
            <section className="rounded-2xl bg-h-ffffff p-4 text-sm shadow-sm">
              <p className="mb-1 text-xs text-muted">ملاحظتك</p>
              <p className="whitespace-pre-wrap">{order.notes}</p>
            </section>
          ) : null}
          {photos.length ? (
            <section className="grid grid-cols-2 gap-2">
              {photos.map((photo) => (
                <a key={photo.url} href={photo.url} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.url} alt={photo.name} className="h-36 w-full rounded-2xl object-cover" />
                </a>
              ))}
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

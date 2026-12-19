import { redirect } from "next/navigation";
import { OrderForm } from "@/components/order-form";
import { canUploadOrderFiles } from "@/lib/drive";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { getCatalog, getWorkTypes } from "@/lib/queries";
import { getWhatsAppSettings } from "@/lib/whatsapp";
import { cairoToday } from "@/lib/domain/dates";
import { orderCode } from "@/lib/types";
import { seesMoney } from "@/lib/domain/status";
import { listDoctorDirectory } from "@/lib/doctor-directory";
import { loadAssignees } from "@/lib/assignees";

export const metadata = { title: "طلب جديد | DentKit" };

export default async function NewOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; kind?: string; doctor?: string }>;
}) {
  const ctx = await requireSession();
  if (!ctx.perms.createOrders) redirect("/orders?perm=create");
  const { from, kind, doctor: doctorParam } = await searchParams;
  const supabase = await createClient();
  const isOwner = seesMoney(ctx.role);

  const [doctors, catalog, workTypes, settings, assignees] = await Promise.all([
    // الفني بيقرا الاسم بس من الـ directory. العيادة للمالك.
    isOwner
      ? supabase
          .from("doctors")
          .select("id, name, clinic")
          .order("name")
          .then(({ data }) => (data ?? []) as { id: string; name: string; clinic: string | null }[])
      : listDoctorDirectory(supabase).then((rows) => rows.map((d) => ({ ...d, clinic: null }))),
    getCatalog(),
    // الأسعار الافتراضية لصاحب المعمل بس
    isOwner ? getWorkTypes() : Promise.resolve([]),
    getWhatsAppSettings(supabase),
    // الإسناد لفني للمالك بس
    isOwner ? loadAssignees(supabase) : Promise.resolve([]),
  ]);

  const doctorPrices: Record<string, Record<string, number>> = {};
  if (isOwner) {
    const { data } = await supabase.from("doctor_prices").select("doctor_id, code, price");
    for (const row of data ?? []) {
      (doctorPrices[row.doctor_id] ??= {})[row.code] = Number(row.price);
    }
  }
  const defaultPrices = isOwner ? Object.fromEntries(workTypes.map((item) => [item.code, item.default_price])) : {};

  // إعادة تصنيع أو إصلاح: نملّي الفورم من الطلب الأصلي
  let initial: React.ComponentProps<typeof OrderForm>["initial"] = { doctor_id: doctorParam };
  let followUpLabel: string | undefined;

  if (from && (kind === "remake" || kind === "repair")) {
    const { data: parent } = await supabase
      .from("orders")
      .select("id, number, doctor_id, patient_name, procedure_code, shade, teeth")
      .eq("id", from)
      .maybeSingle();
    if (parent) {
      const label = kind === "remake" ? "إعادة تصنيع" : "إصلاح";
      initial = {
        doctor_id: parent.doctor_id,
        patient_name: parent.patient_name,
        procedure_code: parent.procedure_code,
        shade: parent.shade,
        teeth: parent.teeth,
        notes: `${label} للطلب ${orderCode(parent.number)}`,
        price: "0",
        kind,
        parent_id: parent.id,
      };
      followUpLabel = `${label} للطلب ${orderCode(parent.number)}. السعر صفر لحد ما تغيّره.`;
    }
  }

  return (
    <>
      <OrderForm
        doctors={doctors}
        procedures={catalog.filter((item) => item.active || item.code === initial.procedure_code)}
        isOwner={isOwner}
        assignees={assignees}
        doctorPrices={doctorPrices}
        defaultPrices={defaultPrices}
        initial={initial}
        followUpLabel={followUpLabel}
        whatsappDefault={settings.on_order_created}
        today={cairoToday()}
        driveConnected={await canUploadOrderFiles(ctx.lab.id)}
      />
    </>
  );
}

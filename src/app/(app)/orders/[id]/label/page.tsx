import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { QrCode } from "@/components/qr-code";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { catalogNames, getCatalog } from "@/lib/queries";
import { getOrigin } from "@/lib/origin";
import { formatDateAr } from "@/lib/domain/dates";
import { formatTeeth } from "@/lib/domain/teeth";
import { orderCode } from "@/lib/types";
import { fillMissingDoctors } from "@/lib/doctor-directory";

export const metadata = { title: "ملصق الطلب | DentKit" };

export default async function OrderLabelPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireSession();
  const { id } = await params;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("orders")
    .select("id, number, doctor_id, patient_name, procedure_code, teeth, shade, due_date, kind, doctor:doctors(name, clinic)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`تعذر تحميل الطلب: ${error.message}`);
  if (!data) notFound();

  type LabelOrder = {
    id: string;
    number: number;
    doctor_id: string;
    patient_name: string;
    procedure_code: string;
    teeth: string[];
    shade: string;
    due_date: string;
    kind: "normal" | "remake" | "repair";
    doctor: { name: string; clinic: string | null } | { name: string; clinic: string | null }[] | null;
  };
  // الفني: الـ embed بيرجع null، فبنكمّل الاسم من doctors_directory
  const [order] = await fillMissingDoctors(supabase, [data as unknown as LabelOrder]);
  const doctor = Array.isArray(order.doctor) ? order.doctor[0] : order.doctor;
  const names = catalogNames(await getCatalog());
  const code = orderCode(order.number);
  // الموبايل لما يمسح الـ QR يفتح الطلب ولوحة تغيير الحالة مباشرة
  const scanUrl = `${await getOrigin()}/orders/${order.id}?panel=status`;

  return (
    <>
      {/* مقاس الملصق عند الطباعة */}
      <style>{`
        @media print {
          @page { size: 80mm 55mm; margin: 0; }
          main { padding: 0 !important; }
        }
      `}</style>

      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">ملصق الطلب {code}</h1>
          <p className="text-[13px] text-muted">
            مقاس الطباعة 80×55 مم. امسح الـ QR بالموبايل عشان تفتح الطلب وتغيّر حالته (لازم تكون مسجّل دخول).
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`/orders/${order.id}`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-h-f1f3ff px-4 text-sm font-medium hover:bg-h-c3e7e4">
            <ArrowRight size={18} className="text-brand" />
            رجوع للطلب
          </Link>
          <PrintButton label="طباعة الملصق" variant="primary" />
        </div>
      </div>

      <div className="print-plain mx-auto flex h-[55mm] w-[80mm] items-stretch gap-2 overflow-hidden rounded-lg border border-dashed border-h-98a2b3 bg-h-ffffff p-[3mm] text-black print:rounded-none print:border-0">
        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <div>
            <p className="truncate text-[9px] font-semibold">{ctx.lab.name}</p>
            <p className="text-[22px] font-bold leading-none" dir="ltr" style={{ textAlign: "right" }}>
              {code}
            </p>
            {order.kind !== "normal" ? (
              <p className="text-[9px] font-semibold">{order.kind === "remake" ? "إعادة تصنيع" : "إصلاح"}</p>
            ) : null}
          </div>
          <div className="space-y-0.5 text-[10px] leading-tight">
            <p className="truncate font-semibold">{doctor?.name ?? "—"}</p>
            <p className="truncate">المريض: {order.patient_name}</p>
            <p className="truncate">{names[order.procedure_code] ?? order.procedure_code}</p>
            <p>
              اللون: <span className="font-semibold">{order.shade}</span>
            </p>
            <p dir="ltr" style={{ textAlign: "right" }} className="truncate">
              {formatTeeth(order.teeth)}
            </p>
            <p>تسليم: {formatDateAr(order.due_date)}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center">
          <QrCode value={scanUrl} size={96} label={`QR الطلب ${code}`} />
        </div>
      </div>
    </>
  );
}

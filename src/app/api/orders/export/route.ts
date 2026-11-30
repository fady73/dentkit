import { NextResponse, type NextRequest } from "next/server";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { catalogNames, getCatalog } from "@/lib/queries";
import { cairoToday, isValidIsoDate } from "@/lib/domain/dates";
import { STATUS_LABELS, isOrderStatus } from "@/lib/domain/status";
import { formatTeeth } from "@/lib/domain/teeth";
import { totalOf } from "@/lib/domain/pricing";
import { orderCode } from "@/lib/types";
import { fillMissingDoctors } from "@/lib/doctor-directory";

export const dynamic = "force-dynamic";

const MAX_ROWS = 5000;

type ExportRow = {
  number: number;
  doctor_id: string;
  patient_name: string;
  procedure_code: string;
  teeth: string[];
  shade: string;
  material: string | null;
  margin: string | null;
  finish: string | null;
  status: string;
  received_on: string;
  due_date: string;
  delivered_on: string | null;
  cancelled_at: string | null;
  order_pricing: unknown;
  doctor: { name: string; clinic: string | null } | { name: string; clinic: string | null }[] | null;
};

// CSV بيتفتح في Excel بالعربي: BOM في الأول، والقيم بين علامات تنصيص
function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  const ctx = await requireSession();
  const supabase = await createClient();
  const isOwner = ctx.role === "owner";
  const params = request.nextUrl.searchParams;

  const status = params.get("status") ?? "all";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";

  let query = supabase
    .from("orders")
    .select(
      `number, doctor_id, patient_name, procedure_code, teeth, shade, material, margin, finish, status, received_on, due_date, delivered_on, cancelled_at, order_pricing(total_price), doctor:doctors(name, clinic)`,
    )
    .order("number", { ascending: false })
    .limit(MAX_ROWS);

  if (isOrderStatus(status)) query = query.eq("status", status).is("cancelled_at", null);
  else if (status === "late") query = query.neq("status", "delivered").is("cancelled_at", null).lt("due_date", cairoToday());
  else if (status === "cancelled") query = query.not("cancelled_at", "is", null);
  else query = query.is("cancelled_at", null);

  if (from && isValidIsoDate(from)) query = query.gte("due_date", from);
  if (to && isValidIsoDate(to)) query = query.lte("due_date", to);

  const [{ data }, catalog] = await Promise.all([query, getCatalog()]);
  const names = catalogNames(catalog);

  const header = [
    "رقم الطلب",
    "الدكتور",
    "العيادة",
    "المريض",
    "التركيبة",
    "الأسنان",
    "اللون",
    "المادة",
    "خط التراجع",
    "التشطيب",
    "الحالة",
    "تاريخ الاستلام",
    "تاريخ التسليم",
    "تاريخ التسليم الفعلي",
    ...(isOwner ? ["السعر"] : []),
    "ملغى",
  ];

  const lines = [header.map(csvCell).join(",")];
  // الفني: اسم الدكتور من doctors_directory (من غير عيادة)
  const exportRows = await fillMissingDoctors(supabase, (data ?? []) as unknown as ExportRow[]);
  for (const row of exportRows) {
    const doctor = Array.isArray(row.doctor) ? row.doctor[0] : row.doctor;
    const cells: unknown[] = [
      orderCode(row.number),
      doctor?.name ?? "",
      doctor?.clinic ?? "",
      row.patient_name,
      names[row.procedure_code] ?? row.procedure_code,
      formatTeeth(row.teeth),
      row.shade,
      row.material ?? "",
      row.margin ?? "",
      row.finish ?? "",
      STATUS_LABELS[row.status as keyof typeof STATUS_LABELS] ?? row.status,
      row.received_on,
      row.due_date,
      row.delivered_on ?? "",
      ...(isOwner ? [totalOf(row.order_pricing)] : []),
      row.cancelled_at ? "نعم" : "",
    ];
    lines.push(cells.map(csvCell).join(","));
  }

  return new NextResponse(`\uFEFF${lines.join("\r\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="orders-${cairoToday()}.csv"`,
    },
  });
}

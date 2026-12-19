import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeftRight,
  ChevronLeft,
  History,
  MessageCircle,
  Pencil,
  QrCode as QrCodeIcon,
  RotateCcw,
  Stethoscope,
  StickyNote,
  Wrench,
  XCircle,
} from "lucide-react";
import clsx from "clsx";
import { OrderFileUpload, OrderFiles } from "@/components/order-files";
import { driveFileId } from "@/lib/drive";
import { ToothChart } from "@/components/tooth-chart";
import { StatusStepper } from "@/components/status-stepper";
import { SubmitForm } from "@/components/submit-form";
import {
  Banner,
  OrderStatusBadge,
  buttonClass,
  inputClass,
  textareaClass,
} from "@/components/ui";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { catalogNames, getCatalog } from "@/lib/queries";
import { pricingOf } from "@/lib/domain/pricing";
import { getMonthLedger, EMPTY_MONTH } from "@/lib/accounts";
import { loadOrderAllocations } from "@/lib/order-payments";
import { OrderPayButton } from "@/components/order-invoice-dialog";
import { PaymentBadge } from "@/components/orders-table";
import { formatEGP, priceLabel } from "@/lib/domain/billing";
import {
  cairoToday,
  formatDateAr,
  formatDateTimeAr,
  monthKeyOf,
  monthLabel,
} from "@/lib/domain/dates";
import { formatPhone, whatsAppLink } from "@/lib/domain/phone";
import { orderReadyMessage, orderReceivedMessage, withLabSignature } from "@/lib/domain/messages";
import {
  STATUS_LABELS,
  availableTargets,
  isLate,
  nextStatus,
  type OrderStatus,
} from "@/lib/domain/status";
import { formatTeeth, formatTeethUniversal } from "@/lib/domain/teeth";
import { orderCode } from "@/lib/types";
import { ConfirmButton, ConfirmDelete } from "@/components/confirm-delete";
import { assignOrder, cancelOrder, changeStatus, confirmDoctorOrder, deleteOrder, rejectDoctorOrder, resetOrderPrice, updatePrice, updateTeeth } from "../actions";
import { doctorPageUrl } from "@/lib/doctor-link";
import { getDirectoryDoctor } from "@/lib/doctor-directory";
import { PrintButton } from "@/components/print-button";
import { seesMoney } from "@/lib/domain/status";
import { LAB_PAGE_ORIGIN_LABEL } from "@/lib/lab-page-orders";
import { labPageOrderIds } from "@/lib/lab-page-orders-server";
import { loadAssignees } from "@/lib/assignees";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

type OrderDetail = {
  id: string;
  number: number;
  doctor_id: string;
  patient_name: string;
  procedure_code: string;
  teeth: string[];
  pontics: string[];
  shade: string;
  material: string | null;
  margin: string | null;
  finish: string | null;
  kind: "normal" | "remake" | "repair";
  parent_id: string | null;
  status: OrderStatus;
  created_at: string;
  received_on: string;
  due_date: string;
  delivered_on: string | null;
  cancelled_at: string | null;
  price: number;
  quantity?: number;
  pricing_mode?: string | null;
  price_note?: string | null;
  notes: string | null;
  doctor: { id: string; name: string; clinic: string | null; phone: string; number: number } | null;
};

const KIND_LABELS = { normal: "", remake: "إعادة تصنيع", repair: "إصلاح" } as const;

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    created?: string;
    error?: string;
    uploadFailed?: string;
    uploading?: string;
    drive?: string;
    panel?: string;
    edit?: string;
  }>;
}) {
  const ctx = await requireSession();
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createClient();
  const isOwner = seesMoney(ctx.role);

  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, number, doctor_id, patient_name, procedure_code, teeth, pontics, shade, material, margin, finish, kind, parent_id, status, created_at, received_on, due_date, delivered_on, cancelled_at, quantity, notes, order_pricing(total_price, unit_price, cost, pricing_mode, price_note), doctor:doctors(id, name, clinic, phone, number)",
    )
    .eq("id", id)
    .maybeSingle();

  // خطأ في الاستعلام (مثلاً عمود ناقص لأن migration لسه متنفذتش) مش معناه إن الطلب مش موجود
  if (error) {
    throw new Error(`تعذر تحميل الطلب: ${error.message}`);
  }
  if (!data) notFound();
  const pricing = pricingOf((data as { order_pricing?: unknown }).order_pricing);
  const order: OrderDetail = {
    ...(data as unknown as OrderDetail),
    price: Number(pricing?.total_price ?? 0),
    pricing_mode: pricing?.pricing_mode ?? "auto",
    price_note: pricing?.price_note ?? null,
  };
  // الفني: الـ embed بيرجع null، فبناخد الاسم بس من doctors_directory (من غير موبايل ولا عيادة)
  let doctor = Array.isArray(order.doctor) ? order.doctor[0] : order.doctor;
  if (!doctor) {
    const basic = await getDirectoryDoctor(supabase, order.doctor_id);
    if (basic) doctor = { ...basic, clinic: null, phone: "", number: 0 };
  }

  const [catalog, { data: events }, { data: files }, { data: people }, parentResult, sourceResult, confirmResult, paymentCount, assignResult, assignees] = await Promise.all([
    getCatalog(),
    supabase
      .from("order_events")
      .select("id, actor_id, from_status, to_status, note, created_at")
      .eq("order_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("order_files").select("id, path, name, size_bytes").eq("order_id", id).order("created_at"),
    supabase.from("profiles").select("id, full_name"),
    order.parent_id
      ? supabase.from("orders").select("id, number").eq("id", order.parent_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("orders").select("source").eq("id", id).maybeSingle(),
    supabase.from("orders").select("confirmed_at, cancel_reason").eq("id", id).maybeSingle(),
    supabase.from("payments").select("id", { count: "exact", head: true }).eq("order_id", id),
    // لو migration 047 لسه متطبقتش العمود مش موجود: الإسناد بيتخفي من غير ما الصفحة تقع
    supabase.from("orders").select("assigned_to").eq("id", id).maybeSingle(),
    isOwner ? loadAssignees(supabase) : Promise.resolve([]),
  ]);
  const assignmentOn = !assignResult.error;
  const assignedTo = assignmentOn ? ((assignResult.data as { assigned_to?: string | null } | null)?.assigned_to ?? null) : null;
  const fromDoctor = !sourceResult.error && (sourceResult.data as { source?: string } | null)?.source === "doctor";
  const fromLabPage = fromDoctor && (await labPageOrderIds(ctx.lab.id, ctx.role, [id])).has(id);
  const confirmRow = confirmResult.error
    ? null
    : (confirmResult.data as { confirmed_at?: string | null; cancel_reason?: string | null } | null);

  const names = catalogNames(catalog);
  const procedureName = names[order.procedure_code] ?? order.procedure_code;
  const peopleById = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name]));
  const today = cairoToday();
  const cancelled = Boolean(order.cancelled_at);
  const awaitingLab = Boolean(fromDoctor && !cancelled && confirmRow && confirmRow.confirmed_at == null);
  const late = isLate({ dueDate: order.due_date, status: order.status, cancelled, today, awaitingLab });
  const code = orderCode(order.number);

  const signedFiles = await Promise.all(
    (files ?? []).map(async (file) => {
      if (file.path.startsWith("dphoto:")) {
        const { data: photo } = await supabase.storage.from("doctor-photos").createSignedUrl(file.path.slice("dphoto:".length), 3600);
        return { ...file, url: photo?.signedUrl ?? null };
      }
      if (driveFileId(file.path)) return { ...file, url: `/api/orders/files/${file.id}` };
      const { data: signed } = await supabase.storage.from("order-files").createSignedUrl(file.path, 3600);
      return { ...file, url: signed?.signedUrl ?? null };
    }),
  );

  // الباقي على الدكتور هذا الشهر (لصاحب المعمل)
  let remainingThisMonth: number | null = null;
  if (isOwner && doctor) {
    const month = monthKeyOf(today);
    const ledger = await getMonthLedger(supabase, month);
    remainingThisMonth = (ledger[doctor.id] ?? EMPTY_MONTH).remaining;
  }

  // المدفوع على الطلب ده بعد توزيع كل دفعات الدكتور (لصاحب المعمل)
  let paidOnOrder = 0;
  if (isOwner && doctor) {
    const allocations = await loadOrderAllocations(supabase, [doctor.id]);
    paidOnOrder = allocations[order.id]?.paid ?? 0;
  }

  // الفني من غير صلاحية تغيير الحالة مبيشوفش الزرار (والـ DB بترفض برضه)
  const targets = ctx.perms.changeStatus ? availableTargets({ from: order.status, cancelled, role: ctx.role }) : [];
  const suggestedTarget = nextStatus(order.status);
  const defaultTarget = suggestedTarget && targets.includes(suggestedTarget) ? suggestedTarget : targets[0];

  const doctorUrl = doctor && isOwner ? await doctorPageUrl(supabase, doctor.id, `/orders/${id}`) : undefined;
  const waText = doctor
    ? withLabSignature(
        order.status === "ready"
          ? orderReadyMessage({ number: code, patient: order.patient_name, url: doctorUrl })
          : orderReceivedMessage({ number: code, procedure: procedureName, dueDate: order.due_date, url: doctorUrl }),
        ctx.lab.name,
      )
    : "";

  const editing = query.edit === "teeth" && !cancelled;
  const showPanel = query.panel === "status" && targets.length > 0;

  return (
    <>
      {query.created ? <Banner tone="ok">تم تسجيل {code}.</Banner> : null}
      {query.drive === "0" ? (
        <Banner tone="warn">الطلب اتسجل، بس الملفات ما اترفعتش. اربط جوجل درايف من الإعدادات الأول.</Banner>
      ) : null}
      {query.drive === "full" ? (
        <Banner tone="danger">الطلب اتسجل، بس الملف ما اترفعش. جوجل درايف بتاعك امتلى. فضي مساحة أو زود مساحة الحساب وبعدين ارفع الملف تاني.</Banner>
      ) : null}
      {query.uploading ? (
        <Banner tone="ok">
          بنرفع {formatCount(Number(query.uploading) || 0, NOUNS.file)} في الخلفية. هتظهر في الملفات تحت خلال ثواني، حدّث الصفحة لو
          ما ظهرتش.
        </Banner>
      ) : null}
      {query.uploadFailed ? (
        <Banner tone="warn">الطلب اتسجل لكن {formatCount(Number(query.uploadFailed) || 0, NOUNS.file)} ما اترفعش (الحد 15 ميجا للملف).</Banner>
      ) : null}
      {query.error ? <Banner tone="danger">{query.error}</Banner> : null}

      <div className="flex flex-col gap-6">
        {/* رأس الطلب */}
        <section
          className={clsx(
            "flex flex-col justify-between gap-4 rounded-xl border bg-h-ffffff p-5 shadow-sm sm:p-6 lg:flex-row lg:items-center",
            cancelled ? "border-line" : late ? "border-danger/30" : order.status === "ready" ? "border-ok/40" : "border-line",
          )}
        >
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl" dir="ltr">
                {code}
              </h1>
              <OrderStatusBadge status={order.status} late={late} cancelled={cancelled} />
              {fromDoctor ? (
                <span className="rounded-full bg-h-eef6f5 px-2.5 py-0.5 text-[13px] font-medium text-brand">
                  {fromLabPage ? LAB_PAGE_ORIGIN_LABEL : "من الدكتور"}
                </span>
              ) : null}
              {order.kind !== "normal" ? (
                <span className="rounded-full bg-h-fffaeb px-2.5 py-0.5 text-[13px] font-medium text-warn">
                  {KIND_LABELS[order.kind]}
                  {parentResult.data ? ` للطلب ${orderCode(parentResult.data.number)}` : ""}
                </span>
              ) : null}
            </div>
            {doctor ? (
              <div className="flex items-center gap-2 text-muted">
                <Stethoscope size={18} className="shrink-0 text-brand" />
                <span className="truncate">
                  {doctor.name}
                  {doctor.clinic ? ` — ${doctor.clinic}` : ""}
                </span>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span className="text-muted">
                المريض: <span className="font-medium text-ink">{order.patient_name}</span>
              </span>
              <span className="text-muted">
                التركيبة: <span className="font-medium text-ink">{procedureName}</span>
              </span>
              <span className="text-muted">
                اللون: <span className="font-medium text-ink">{order.shade}</span>
              </span>
              <span className="text-muted">
                التسليم:{" "}
                <span className={clsx("font-medium", late && !cancelled ? "text-danger" : "text-ink")}>
                  {formatDateAr(order.due_date)}
                </span>
              </span>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-3">
            {!isOwner ? <PrintButton label="طباعة كارت الشغل" /> : null}
            {targets.length ? (
              <Link
                href={`/orders/${id}?panel=status`}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-active"
              >
                <ArrowLeftRight size={20} />
                تغيير الحالة
              </Link>
            ) : null}
            {!cancelled && order.status === "ready" && doctor?.phone ? (
              <a
                href={whatsAppLink(doctor.phone, waText)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-ok px-4 text-sm font-medium text-white transition-colors hover:opacity-90"
              >
                <MessageCircle size={20} />
                بلّغ الدكتور على واتساب
              </a>
            ) : isOwner && doctor ? (
              <a
                href={whatsAppLink(doctor.phone, waText)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-h-f1f3ff px-4 text-sm font-medium transition-colors hover:bg-h-c3e7e4"
              >
                <MessageCircle size={20} className="text-brand" />
                واتساب
              </a>
            ) : null}
            {!cancelled ? (
              <form action={cancelOrder}>
                <input type="hidden" name="order_id" value={id} />
                <ConfirmButton
                  title="إلغاء الطلب؟"
                  description="الطلب هيتعلّم ملغي وهيتشال من الطلبات الشغّالة ومن حساب الدكتور. الإلغاء مفيهوش رجوع من هنا."
                  confirmLabel="نعم، الغي الطلب"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-h-ffdad6 px-4 text-sm font-medium text-h-93000a transition-colors hover:bg-danger hover:text-white disabled:opacity-60"
                >
                  <XCircle size={20} />
                  إلغاء الطلب
                </ConfirmButton>
              </form>
            ) : null}
            {isOwner && !cancelled && order.status === "receive" && (files ?? []).length === 0 && !paymentCount.error && (paymentCount.count ?? 0) === 0 ? (
              <ConfirmDelete
                action={deleteOrder}
                fields={{ order_id: id }}
                title="حذف الطلب؟"
                description="الطلب لسه مستلم وما عليه ملفات ولا دفعات. الحذف نهائي ومش هيرجع."
                confirmLabel="نعم، احذف الطلب"
                triggerLabel="حذف الطلب"
              />
            ) : null}
          </div>
        </section>

        {awaitingLab && isOwner ? (
          <section className="no-print flex flex-col gap-3 rounded-xl bg-h-fffaeb p-4">
            <p className="text-sm font-medium">طلب من الدكتور، ومستني تأكيدك. التأخير هيتحسب من وقت التأكيد.</p>
            <form action={confirmDoctorOrder}>
              <input type="hidden" name="order_id" value={id} />
              <button className={buttonClass("primary")}>تأكيد الطلب</button>
            </form>
            <form action={rejectDoctorOrder} className="flex flex-col gap-2">
              <input type="hidden" name="order_id" value={id} />
              <input name="reason" dir="auto" required placeholder="سبب الرفض، الدكتور هيشوفه" className={inputClass} />
              <button className={buttonClass("danger")}>رفض الطلب</button>
            </form>
          </section>
        ) : null}

        {cancelled ? (
          <div className="[&>div]:mb-0">
            <Banner tone="danger">
              الطلب ملغى ومش داخل في أي فاتورة.
              {confirmRow?.cancel_reason ? ` السبب: ${confirmRow.cancel_reason}` : ""}
            </Banner>
          </div>
        ) : awaitingLab ? (
          <div className="[&>div]:mb-0">
            <Banner tone="warn">مستني تأكيد المعمل، ولسه مش داخل خط الشغل.</Banner>
          </div>
        ) : (
          <StatusStepper status={order.status} />
        )}

        <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* العمود الجانبي */}
          <aside className="flex flex-col gap-6 lg:col-span-4">
            {assignmentOn && !cancelled ? (
              <section className="no-print flex flex-col gap-3 rounded-xl bg-h-ffffff p-5 shadow-sm">
                <span className="text-xs font-semibold text-h-6e7978">الفني المسؤول</span>
                {isOwner && order.status !== "delivered" ? (
                  <form action={assignOrder} className="flex flex-col gap-2">
                    <input type="hidden" name="order_id" value={id} />
                    <select
                      name="assigned_to"
                      defaultValue={assignedTo ?? ""}
                      aria-label="الفني المسؤول"
                      className="h-10 w-full rounded-lg border border-h-d0d5dd bg-h-ffffff px-3 text-sm text-ink shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                    >
                      <option value="">بدون إسناد</option>
                      {assignedTo && !assignees.some((person) => person.id === assignedTo) ? (
                        <option value={assignedTo}>{peopleById[assignedTo] ?? "فني سابق"} (غير متاح)</option>
                      ) : null}
                      {assignees.map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.name}
                          {person.role === "owner" ? " (المالك)" : ""}
                        </option>
                      ))}
                    </select>
                    <button className={buttonClass("secondary")}>حفظ الإسناد</button>
                  </form>
                ) : (
                  <span className="font-medium">
                    {assignedTo ? (assignedTo === ctx.userId ? "أنت" : (peopleById[assignedTo] ?? "فني")) : "مش متسند لحد"}
                  </span>
                )}
              </section>
            ) : null}
            {doctor ? (
              <section className="flex flex-col gap-4 rounded-xl bg-h-ffffff p-6 shadow-sm">
                <span className="text-xs font-semibold text-h-6e7978">بيانات الدكتور</span>
                <div className="flex items-center gap-3">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand text-lg font-semibold text-white">
                    {doctor.name.replace(/^د\.?\s*/, "").trim().charAt(0) || "د"}
                  </span>
                  <div className="flex min-w-0 flex-col">
                    <Link href={`/doctors/${doctor.id}`} className="truncate text-base font-semibold hover:text-brand">
                      {doctor.name}
                    </Link>
                    {doctor.clinic ? <span className="truncate text-[13px] text-muted">{doctor.clinic}</span> : null}
                  </div>
                </div>
                {isOwner ? (
                  <div className="flex flex-col gap-3 rounded-lg bg-h-f1f3ff p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[13px] text-muted">رقم الموبايل</span>
                      <span className="font-medium" dir="ltr">
                        {formatPhone(doctor.phone)}
                      </span>
                    </div>
                    {remainingThisMonth != null ? (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[13px] text-muted">الباقي عليه {monthLabel(monthKeyOf(today))}</span>
                        <span className="text-base font-semibold text-brand">{formatEGP(remainingThisMonth)}</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </section>
            ) : null}


            {!cancelled && ctx.perms.createOrders ? (
              <section className="no-print flex flex-col gap-2 rounded-xl bg-h-ffffff p-4 shadow-sm">
                <span className="px-2 py-1 text-xs font-semibold text-h-6e7978">إجراءات سريعة</span>
                <Link
                  href={`/orders/new?from=${id}&kind=remake`}
                  className="flex items-center justify-between rounded-lg bg-h-f1f3ff px-3 py-2.5 transition-colors hover:bg-h-c3e7e4/60"
                >
                  <span className="flex items-center gap-2.5">
                    <RotateCcw size={20} className="text-brand" />
                    إعادة تصنيع
                  </span>
                  <ChevronLeft size={18} className="text-h-98a2b3" />
                </Link>
                <Link
                  href={`/orders/new?from=${id}&kind=repair`}
                  className="flex items-center justify-between rounded-lg bg-h-f1f3ff px-3 py-2.5 transition-colors hover:bg-h-c3e7e4/60"
                >
                  <span className="flex items-center gap-2.5">
                    <Wrench size={20} className="text-brand" />
                    إصلاح
                  </span>
                  <ChevronLeft size={18} className="text-h-98a2b3" />
                </Link>
                <Link
                  href={`/orders/${id}/label`}
                  className="flex items-center justify-between rounded-lg bg-h-f1f3ff px-3 py-2.5 transition-colors hover:bg-h-c3e7e4/60"
                >
                  <span className="flex items-center gap-2.5">
                    <QrCodeIcon size={20} className="text-brand" />
                    طباعة ملصق QR
                  </span>
                  <ChevronLeft size={18} className="text-h-98a2b3" />
                </Link>
              </section>
            ) : null}
          </aside>

          {/* المحتوى الرئيسي */}
          <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
            <section className="flex flex-col gap-4 rounded-xl bg-h-ffffff p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col">
                  <h2 className="text-xl font-semibold">مخطط الأسنان</h2>
                  <span className="text-[13px] text-muted">
                    FDI: {formatTeeth(order.teeth) || "—"} · Universal: {formatTeethUniversal(order.teeth) || "—"}
                  </span>
                </div>
                {!cancelled && !editing ? (
                  <Link
                    href={`/orders/${id}?edit=teeth`}
                    className="no-print inline-flex h-10 items-center gap-2 rounded-lg bg-h-f1f3ff px-4 text-sm font-medium transition-colors hover:bg-h-c3e7e4"
                  >
                    <Pencil size={18} className="text-brand" />
                    تعديل الأسنان
                  </Link>
                ) : null}
              </div>
              {editing ? (
                <SubmitForm
                  action={updateTeeth}
                  submitLabel="حفظ الأسنان"
                  footerExtra={
                    <Link href={`/orders/${id}`} className={buttonClass("secondary")}>
                      إلغاء
                    </Link>
                  }
                >
                  <input type="hidden" name="order_id" value={id} />
                  <ToothChart editable initial={order.teeth} />
                </SubmitForm>
              ) : (
                <div className="overflow-x-auto rounded-xl bg-h-f1f3ff/50 p-4">
                  <ToothChart initial={order.teeth} />
                </div>
              )}
            </section>

            <section className="flex flex-col gap-4 rounded-xl bg-h-ffffff p-6 shadow-sm">
              <h2 className="text-xl font-semibold">تفاصيل الطلب</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Tile label="المريض" value={order.patient_name} />
                <Tile label="التركيبة" value={procedureName} />
                <Tile label="اللون" value={order.shade} accent />
                {order.material ? <Tile label="المادة" value={order.material} /> : null}
                {order.margin ? <Tile label="خط التراجع" value={order.margin} /> : null}
                {order.finish ? <Tile label="التشطيب" value={order.finish} /> : null}
                <Tile label="تاريخ الإنشاء" value={formatDateTimeAr(order.created_at)} plain />
                {order.status === "delivered" ? (
                  <>
                    <Tile label="اتسلم يوم" value={order.delivered_on ? formatDateAr(order.delivered_on) : "—"} plain />
                    <Tile label="الميعاد اللي كان متفق عليه" value={formatDateAr(order.due_date)} plain />
                  </>
                ) : (
                  <Tile label="ميعاد التسليم المتوقع" value={formatDateAr(order.due_date)} plain danger={late} />
                )}
                {isOwner ? <Tile label="السعر" value={priceLabel(order.price)} accent /> : null}
              </div>
              {isOwner && !cancelled ? (
                <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg bg-h-f8f9fc p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-xs font-semibold text-h-6e7978">الدفع</span>
                    <PaymentBadge price={Number(order.price)} paid={paidOnOrder} />
                  </div>
                  <OrderPayButton
                    order={{
                      id: order.id,
                      number: order.number,
                      patient_name: order.patient_name,
                      procedure_code: order.procedure_code,
                      teeth: order.teeth,
                      shade: order.shade,
                      due_date: order.due_date,
                      status: order.status,
                      cancelled_at: order.cancelled_at,
                      price: Number(order.price),
                      paid: paidOnOrder,
                      doctor: null,
                    }}
                    names={names}
                    today={today}
                  />
                </div>
              ) : null}
              <div className="flex items-start gap-2.5 rounded-lg bg-h-f1f3ff p-3.5">
                <StickyNote size={20} className="mt-0.5 shrink-0 text-brand" />
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-semibold text-h-6e7978">ملاحظات</span>
                  <span className="whitespace-pre-wrap">{order.notes || "—"}</span>
                </div>
              </div>

              {isOwner && !cancelled ? (
                <div className="no-print border-t border-line pt-4">
                  <p className="mb-3 flex flex-wrap items-center gap-2 text-[13px] text-muted">
                    <span>
                      الكمية <span className="font-semibold text-ink">{order.quantity ?? 1}</span>
                    </span>
                    <span aria-hidden>·</span>
                    {order.pricing_mode === "manual" ? (
                      <span className="rounded-full bg-h-fffaeb px-2.5 py-0.5 text-xs font-semibold text-warn">معدّل يدويًا</span>
                    ) : order.pricing_mode === "legacy" ? (
                      <span>طلب قديم بسعره المحفوظ</span>
                    ) : (
                      <span>محسوب تلقائيًا (الكمية × سعر الوحدة)</span>
                    )}
                  </p>
                  {order.price_note ? <p className="mb-3 text-[13px] text-muted">{order.price_note}</p> : null}
                  {order.pricing_mode === "manual" ? (
                    <form action={resetOrderPrice} className="mb-3">
                      <input type="hidden" name="order_id" value={id} />
                      <ConfirmButton
                        title="الرجوع للحساب التلقائي؟"
                        description="السعر اللي عدّلته يدويًا هيتمسح، والسعر هيتحسب تاني من الكمية وسعر الوحدة."
                        confirmLabel="نعم، ارجع للتلقائي"
                        className="rounded-lg bg-h-e9edff px-3 py-1.5 text-sm font-medium text-brand hover:bg-h-e0e8ff disabled:opacity-60"
                      >
                        رجوع للحساب التلقائي
                      </ConfirmButton>
                    </form>
                  ) : null}
                  <SubmitForm
                    action={updatePrice}
                    submitLabel="حفظ السعر"
                    variant="secondary"
                    className="flex flex-wrap items-end gap-3"
                  >
                    <input type="hidden" name="order_id" value={id} />
                    <label className="block">
                      <span className="mb-1.5 block text-sm font-medium text-h-344054">تعديل السعر</span>
                      <input
                        name="price"
                        defaultValue={String(order.price)}
                        inputMode="decimal"
                        className={`${inputClass} w-40`}
                        dir="ltr"
                      />
                    </label>
                  </SubmitForm>
                </div>
              ) : null}
            </section>

            <section className="flex flex-col gap-4 rounded-xl bg-h-ffffff p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold">المرفقات</h2>
                <span className="text-xs font-semibold text-h-6e7978">
                  {signedFiles.length ? formatCount(signedFiles.length, NOUNS.file) : "مفيش ملفات"}
                </span>
              </div>
              {signedFiles.length ? (
                <OrderFiles
                  orderId={id}
                  files={signedFiles.map((file) => ({
                    id: file.id,
                    name: file.name,
                    url: file.url,
                    size_bytes: file.size_bytes,
                  }))}
                />
              ) : (
                <p className="rounded-lg bg-h-f1f3ff p-4 text-center text-muted">مفيش مرفقات.</p>
              )}
              <OrderFileUpload orderId={id} />
            </section>

            <section className="flex flex-col gap-4 rounded-xl bg-h-ffffff p-6 shadow-sm">
              <h2 className="text-xl font-semibold">سجل الحركة</h2>
              <ul className="flex flex-col gap-3">
                {(events ?? []).map((event) => (
                  <li key={event.id} className="flex items-start gap-3 rounded-lg bg-h-f1f3ff p-3.5">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-white">
                      <History size={16} />
                    </span>
                    <div className="flex flex-col gap-1">
                      <span className="font-medium">{describeEvent(event)}</span>
                      <span className="text-[13px] text-h-98a2b3">
                        {formatDateTimeAr(event.created_at)} · {(event.actor_id && peopleById[event.actor_id]) || "—"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </div>

      {showPanel ? (
        <div className="fixed inset-0 z-40 flex">
          <Link href={`/orders/${id}`} aria-label="إغلاق" className="flex-1 bg-black/40" />
          <aside className="flex w-[92vw] max-w-[420px] flex-col overflow-y-auto bg-h-ffffff p-5 shadow-xl sm:p-6">
            <h2 className="text-xl font-semibold">تغيير الحالة</h2>
            <p className="mb-5 mt-1 text-muted">
              {code} — الحالة الحالية: {STATUS_LABELS[order.status]}
            </p>
            <SubmitForm
              action={changeStatus}
              submitLabel="تأكيد"
              footerExtra={
                <Link href={`/orders/${id}`} className={buttonClass("secondary")}>
                  إلغاء
                </Link>
              }
            >
              <input type="hidden" name="order_id" value={id} />
              <div className="space-y-2">
                {targets.map((target) => (
                  <label
                    key={target}
                    className="flex cursor-pointer items-center gap-3 rounded-lg border border-line px-4 py-3 has-[:checked]:border-brand has-[:checked]:bg-h-eef6f5"
                  >
                    <input
                      type="radio"
                      name="to"
                      value={target}
                      defaultChecked={target === defaultTarget}
                      className="size-4 accent-brand"
                    />
                    <span className="font-medium">{STATUS_LABELS[target]}</span>
                    {target === suggestedTarget ? <span className="text-[13px] text-brand">مقترحة</span> : null}
                  </label>
                ))}
              </div>
              <label className="mt-5 block">
                <span className="mb-1.5 block text-sm font-medium text-h-344054">ملاحظة (اختياري)</span>
                <textarea name="note" rows={3} dir="auto" className={textareaClass} />
              </label>
            </SubmitForm>
          </aside>
        </div>
      ) : null}
    </>
  );
}

function Tile({
  label,
  value,
  accent,
  plain,
  danger,
}: {
  label: string;
  value: string;
  accent?: boolean;
  plain?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-h-f1f3ff p-3.5">
      <span className="text-xs font-semibold text-h-6e7978">{label}</span>
      <span
        className={clsx(
          plain ? "font-medium" : "text-base font-semibold",
          accent && "text-brand",
          danger && "text-danger",
        )}
      >
        {value || "—"}
      </span>
    </div>
  );
}

function describeEvent(event: { from_status: string | null; to_status: string | null; note: string | null }) {
  const label = (status: string | null) => (status ? STATUS_LABELS[status as OrderStatus] ?? status : "");
  if (event.from_status && event.to_status) {
    return `من ${label(event.from_status)} إلى ${label(event.to_status)}${event.note ? ` — ${event.note}` : ""}`;
  }
  if (event.to_status && !event.from_status) {
    return event.note ? `تسجيل الطلب — ${event.note}` : "تسجيل الطلب";
  }
  return event.note ?? "";
}

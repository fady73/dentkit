import Link from "next/link";
import { notFound } from "next/navigation";
import clsx from "clsx";
import {
  ClipboardList,
  FileText,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Receipt,
  Tag,
  Wallet,
  BellRing,
} from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CopyLinkButton } from "@/components/copy-link-button";
import { ConfirmDelete } from "@/components/confirm-delete";
import { QrCode } from "@/components/qr-code";
import { regenerateDoctorLink } from "../actions";
import { DoctorFields } from "@/components/doctor-fields";
import { getOrigin } from "@/lib/origin";
import { withLabSignature } from "@/lib/domain/messages";
import type { OrderListRow } from "@/components/orders-table";
import { DoctorOrdersList, type DoctorOrderRow } from "@/components/doctor-orders-list";
import { SubmitForm } from "@/components/submit-form";
import { DoctorNotifyForm } from "@/components/doctor-notify-form";
import { getLabAccess } from "@/lib/plan-access";
import { hasFeature } from "@/lib/plans";
import { Banner, Card, EmptyState, buttonClass, inputClass, tdClass, thClass, trClass } from "@/components/ui";
import { requireSession } from "@/lib/session";
import { seesMoney } from "@/lib/domain/status";
import { getDirectoryDoctor } from "@/lib/doctor-directory";
import { createClient } from "@/lib/supabase/server";
import { catalogNames, getCatalog, getWorkTypes } from "@/lib/queries";
import { loadOrderAllocations } from "@/lib/order-payments";
import { totalOf } from "@/lib/domain/pricing";
import { formatBalance } from "@/lib/domain/balance";
import { effectivePrice, formatEGP, priceLabel, remaining, sum } from "@/lib/domain/billing";
import { cairoToday, formatDateAr, formatDateTimeAr, monthBounds, monthKeyOf, monthLabel } from "@/lib/domain/dates";
import { formatPhone, whatsAppLink } from "@/lib/domain/phone";
import { updateDoctor, savePrices } from "../actions";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

const METHOD_LABELS: Record<string, string> = { cash: "نقدي", transfer: "تحويل", instapay: "إنستاباي" };

type AccountData = {
  billed: number;
  paid: number;
  balance: number;
  lastDelivered: string | null;
  payments: { id: string; amount: number; paid_on: string; method: string; note: string | null }[];
};

async function loadAccount(supabase: SupabaseClient, doctorId: string): Promise<AccountData> {
  const [{ data: delivered }, { data: payments }] = await Promise.all([
    supabase
      .from("orders")
      .select("order_pricing(total_price), delivered_on")
      .eq("doctor_id", doctorId)
      .eq("status", "delivered")
      .is("cancelled_at", null),
    supabase
      .from("payments")
      .select("id, amount, paid_on, method, note")
      .eq("doctor_id", doctorId)
      .order("paid_on", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  const billed = sum((delivered ?? []).map((order) => totalOf(order.order_pricing)));
  const paid = sum((payments ?? []).map((payment) => Number(payment.amount)));
  const lastDelivered =
    (delivered ?? [])
      .map((order) => order.delivered_on as string | null)
      .filter((day): day is string => Boolean(day))
      .sort()
      .at(-1) ?? null;

  return {
    billed,
    paid,
    balance: remaining(billed, paid),
    lastDelivered,
    payments: (payments ?? []).map((payment) => ({ ...payment, amount: Number(payment.amount) })),
  };
}

type PushRow = { push_status: string; push_status_at: string | null };

type PushLogRow = {
  kind: string;
  result: string;
  status_code: number | null;
  detail: string | null;
  created_at: string;
};

const PUSH_TONE: Record<string, string> = {
  enabled: "bg-h-ecfdf3 text-ok",
  denied: "bg-h-fef3f2 text-danger",
  off: "bg-h-f2f4f7 text-muted",
  unsupported: "bg-h-f2f4f7 text-muted",
  unknown: "bg-h-fffaeb text-h-b54708",
};

const PUSH_KIND_LABELS: Record<string, string> = {
  order_status: "تحديث طلب",
  payment_reminder: "تذكير دفع",
  manual: "رسالة من المعمل",
};

function pushResultText(row: PushLogRow): { text: string; tone: string } {
  if (row.result === "sent") return { text: "وصل للجهاز", tone: "text-ok" };
  if (row.result === "no_subscription") return { text: "ما اتبعتش", tone: "text-muted" };
  const code = row.status_code;
  let hint = row.detail ?? "فشل";
  if (code === 404 || code === 410) hint = "الاشتراك انتهى، لازم الدكتور يفعّل تاني";
  else if (code === 401 || code === 403) hint = "مشكلة في مفاتيح الإشعارات على السيرفر";
  else if (code === 413) hint = "حجم الرسالة كبير";
  else if (code === 429 || (code !== null && code >= 500)) hint = "خدمة الإشعارات مشغولة، هتتعاد تلقائياً";
  return { text: hint, tone: "text-danger" };
}

const PUSH_LABELS: Record<string, string> = {
  enabled: "مفعّلة",
  off: "مش مفعّلة",
  denied: "متقفلة من المتصفح",
  unsupported: "المتصفح مش بيدعمها",
  unknown: "لسه مش معروف",
};

export default async function DoctorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; edit?: string }>;
}) {
  const ctx = await requireSession();
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createClient();
  const isOwner = seesMoney(ctx.role);
  const today = cairoToday();

  // الفني بياخد الاسم بس من الـ directory. باقي البيانات مبتتقراش له أصلاً.
  type DoctorFull = {
    id: string;
    number: number | null;
    name: string;
    clinic: string | null;
    phone: string;
    delivery_address: string | null;
    note: string | null;
  };
  let doctor: DoctorFull | null;
  if (isOwner) {
    const { data } = await supabase
      .from("doctors")
      .select("id, number, name, clinic, phone, delivery_address, note")
      .eq("id", id)
      .maybeSingle();
    doctor = data as DoctorFull | null;
  } else {
    const basic = await getDirectoryDoctor(supabase, id);
    doctor = basic ? { ...basic, number: null, clinic: null, phone: "", delivery_address: null, note: null } : null;
  }
  if (!doctor) notFound();

  const tab = isOwner && (query.tab === "prices" || query.tab === "account") ? query.tab : "orders";
  const tabs = [
    { key: "orders", label: "الطلبات", icon: ClipboardList },
    ...(isOwner
      ? [
          { key: "prices", label: "الأسعار", icon: Tag },
          { key: "account", label: "الحساب", icon: Wallet },
        ]
      : []),
  ];

  const month = monthBounds(monthKeyOf(today));
  const [catalog, openRes, totalRes, monthRes, account] = await Promise.all([
    getCatalog(),
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("doctor_id", id)
      .neq("status", "delivered")
      .is("cancelled_at", null),
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("doctor_id", id).is("cancelled_at", null),
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("doctor_id", id)
      .eq("status", "delivered")
      .is("cancelled_at", null)
      .gte("delivered_on", month.start)
      .lt("delivered_on", month.end),
    isOwner ? loadAccount(supabase, id) : Promise.resolve(null),
  ]);
  const names = catalogNames(catalog);

  // رابط الحساب العام (لصاحب المعمل). التوكن بيتجاب لوحده عشان الصفحة تشتغل حتى لو migration 007 لسه متنفذتش.
  let portalUrl: string | null = null;
  if (isOwner) {
    const { data: tokenRow } = await supabase.from("doctors").select("portal_token").eq("id", id).maybeSingle();
    const portalToken = (tokenRow as { portal_token?: string } | null)?.portal_token;
    const origin = portalToken ? await getOrigin() : "";
    portalUrl = portalToken && origin ? `${origin}/d/${portalToken}` : null;
  }
  const portalText = withLabSignature(
    `لينكك على DentKit. منه تتابع طلباتك وحسابك، وتبعت طلب جديد:\n${portalUrl ?? ""}`,
    ctx.lab.name,
  );
  // حالة الإشعارات على جهاز الدكتور. لو migration 010 لسه متنفذتش، الصفحة بتفضل شغالة من غير الكارت ده.
  let pushState: PushRow | null = null;
  if (isOwner) {
    const { data: pushRow } = await supabase
      .from("doctors")
      .select("push_status, push_status_at")
      .eq("id", id)
      .maybeSingle();
    pushState = (pushRow as PushRow | null) ?? null;
  }
  // آخر محاولات الإشعارات للدكتور (لو migration 011 لسه متنفذتش، القايمة بتفضل فاضية)
  let pushLog: PushLogRow[] = [];
  if (isOwner) {
    const { data: logRows } = await supabase
      .from("push_log")
      .select("kind, result, status_code, detail, created_at")
      .eq("doctor_id", id)
      .order("created_at", { ascending: false })
      .limit(8);
    pushLog = (logRows ?? []) as PushLogRow[];
  }
  const notifyAllowed = isOwner ? hasFeature(await getLabAccess(ctx.lab.id), "doctor_push") : false;
  const activateText = withLabSignature(
    `فعّل إشعارات حسابك على موبايلك عشان توصلك تحديثات طلباتك:\n${portalUrl ?? ""}\nافتح الرابط واضغط «فعّل الإشعارات».`,
    ctx.lab.name,
  );
  const initial = doctor.name.replace(/^د\.?\s*/, "").trim().charAt(0) || "د";

  const kpis = [
    { label: "طلبات مفتوحة", value: String(openRes.count ?? 0), tone: (openRes.count ?? 0) > 0 ? "text-brand" : "text-muted" },
    { label: "اتسلم الشهر ده", value: String(monthRes.count ?? 0), tone: "text-ink" },
    { label: "إجمالي الطلبات", value: String(totalRes.count ?? 0), tone: "text-ink" },
    ...(account
      ? [
          {
            label: "الرصيد",
            value: formatBalance(account.balance).kind === "settled" ? "خالص" : formatBalance(account.balance).text,
            tone: formatBalance(account.balance).kind === "settled" ? "text-ok" : formatBalance(account.balance).textClass,
          },
        ]
      : []),
  ];

  const needsPush = isOwner && pushState?.push_status !== "enabled";

  return (
    <div className="flex flex-col gap-6">
      {needsPush ? (
        <Banner tone="warn">
          الدكتور لسه مفعّلش الإشعارات، ابعتله رسالة تفعيل.
          {portalUrl ? (
            <>
              {" "}
              <a href={whatsAppLink(doctor.phone, activateText)} target="_blank" rel="noreferrer" className="font-semibold underline">
                ابعت الرسالة
              </a>
            </>
          ) : null}
        </Banner>
      ) : null}
      <section className="rounded-xl bg-h-ffffff p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="flex min-w-0 items-center gap-4">
            <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-brand text-2xl font-semibold text-white">
              {initial}
            </span>
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="truncate text-2xl font-semibold">{doctor.name}</h1>
                {account ? (
                  <span
                    className={clsx(
                      "rounded-full px-3 py-1 text-sm font-semibold",
                      formatBalance(account.balance).kind === "settled" ? "bg-h-ecfdf3 text-ok" : formatBalance(account.balance).badgeClass,
                    )}
                  >
                    {formatBalance(account.balance).text}
                  </span>
                ) : null}
                {doctor.number ? (
                  <span className="rounded-full bg-h-e9edff px-2.5 py-0.5 text-xs font-medium text-h-3e4948" dir="ltr">
                    #{doctor.number}
                  </span>
                ) : null}
              </div>
              {isOwner ? (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted">
                  {doctor.clinic ? <span className="font-medium text-ink">{doctor.clinic}</span> : null}
                  <span className="inline-flex items-center gap-1.5" dir="ltr">
                    <Phone size={15} className="text-brand" />
                    {formatPhone(doctor.phone)}
                  </span>
                  {doctor.delivery_address ? (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin size={15} className="text-brand" />
                      {doctor.delivery_address}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/orders/new?doctor=${id}`}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-active"
            >
              <Plus size={18} />
              طلب جديد
            </Link>
            {isOwner ? (
              <Link
                href={`/accounts/${id}?m=${monthKeyOf(today)}`}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-h-f1f3ff px-4 text-sm font-medium transition-colors hover:bg-h-c3e7e4"
              >
                <Receipt size={18} className="text-brand" />
                فاتورة الشهر
              </Link>
            ) : null}
            {isOwner ? (
              <>
                <a
                  href={whatsAppLink(doctor.phone, "")}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="واتساب"
                  title="واتساب"
                  className="flex size-10 items-center justify-center rounded-lg bg-h-f1f3ff text-brand transition-colors hover:bg-h-c3e7e4"
                >
                  <MessageCircle size={19} />
                </a>
                <a
                  href={`tel:${doctor.phone}`}
                  aria-label="اتصال"
                  title="اتصال"
                  className="flex size-10 items-center justify-center rounded-lg bg-h-f1f3ff text-brand transition-colors hover:bg-h-c3e7e4"
                >
                  <Phone size={19} />
                </a>
                <Link
                  href={`/doctors/${id}?edit=1`}
                  aria-label="تعديل البيانات"
                  title="تعديل البيانات"
                  className="flex size-10 items-center justify-center rounded-lg bg-h-f1f3ff text-brand transition-colors hover:bg-h-c3e7e4"
                >
                  <Pencil size={18} />
                </Link>
              </>
            ) : null}
          </div>
        </div>

        {isOwner && doctor.note ? (
          <div className="mt-5 flex items-start gap-2.5 rounded-lg bg-h-f1f3ff p-3.5">
            <FileText size={20} className="mt-0.5 shrink-0 text-brand" />
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-h-6e7978">ملاحظات</span>
              <span className="whitespace-pre-wrap text-sm">{doctor.note}</span>
            </div>
          </div>
        ) : null}
      </section>

      {portalUrl ? (
        <section className="no-print flex flex-col gap-4 rounded-xl bg-h-ffffff p-5 shadow-sm md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <QrCode value={portalUrl} size={88} label="لينك الدكتور" />
            <div>
              <h2 className="font-semibold">لينك الدكتور</h2>
              <p className="text-[13px] text-muted">لينك واحد: الطلبات، وطلب جديد، والحساب.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <CopyLinkButton url={portalUrl} />
            <a
              href={whatsAppLink(doctor.phone, portalText)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white transition-colors hover:bg-brand-active"
            >
              <MessageCircle size={18} />
              واتساب
            </a>
            {isOwner ? (
              <ConfirmDelete
                action={regenerateDoctorLink}
                fields={{ doctor_id: id }}
                title="إعادة توليد اللينك؟"
                description="اللينك القديم هيقف، ولازم تبعت اللينك الجديد للدكتور."
                confirmLabel="ولّد لينك جديد"
                triggerLabel="إعادة توليد"
              />
            ) : null}
          </div>
        </section>
      ) : null}

      {portalUrl && notifyAllowed ? (
        <section className="no-print flex flex-col gap-3 rounded-xl bg-h-ffffff p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing size={16} className="text-brand" />
              <h2 className="text-sm font-semibold">إشعار للدكتور</h2>
              {pushState ? (
                <span
                  className={clsx(
                    "rounded-full px-2 py-0.5 text-[11px] font-medium",
                    PUSH_TONE[pushState.push_status] ?? PUSH_TONE.unknown,
                  )}
                >
                  {PUSH_LABELS[pushState.push_status] ?? PUSH_LABELS.unknown}
                </span>
              ) : null}
            </div>
            {pushState && pushState.push_status !== "enabled" ? (
              <a
                href={whatsAppLink(doctor.phone, activateText)}
                target="_blank"
                rel="noreferrer"
                className="text-[13px] font-medium text-brand"
              >
                ابعت رسالة التفعيل
              </a>
            ) : null}
          </div>
          <DoctorNotifyForm doctorId={id} />
          {pushLog.length ? (
            <ul className="divide-y divide-line">
              {pushLog.slice(0, 3).map((row, index) => {
                const result = pushResultText(row);
                return (
                  <li key={index} className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
                    <span className="min-w-0 truncate text-muted">
                      {PUSH_KIND_LABELS[row.kind] ?? row.kind} · {formatDateTimeAr(row.created_at)}
                    </span>
                    <span className={clsx("shrink-0 font-medium", result.tone)}>{result.text}</span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      ) : null}

      {isOwner && query.edit ? (
        <Card className="max-w-[720px] border-transparent p-6">
          <h2 className="mb-4 text-lg font-semibold">تعديل بيانات الدكتور</h2>
          <SubmitForm
            action={updateDoctor}
            submitLabel="حفظ"
            footerExtra={
              <Link href={`/doctors/${id}`} className={buttonClass("secondary")}>
                إلغاء
              </Link>
            }
          >
            <input type="hidden" name="doctor_id" value={id} />
            <DoctorFields values={doctor} />
          </SubmitForm>
        </Card>
      ) : null}

      <div className={clsx("grid grid-cols-2 gap-4", kpis.length > 3 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl bg-h-ffffff p-5 shadow-sm">
            <p className="text-xs font-semibold text-h-6e7978">{kpi.label}</p>
            <p className={clsx("mt-2 text-2xl font-semibold", kpi.tone)}>{kpi.value}</p>
          </div>
        ))}
      </div>

      <div className="inline-flex w-fit gap-1 rounded-lg bg-h-e9edff p-1">
        {tabs.map(({ key, label, icon: Icon }) => (
          <Link
            key={key}
            href={`/doctors/${id}?tab=${key}`}
            className={clsx(
              "flex items-center gap-1.5 rounded px-4 py-1.5 text-sm font-medium transition-all",
              tab === key ? "bg-brand text-white shadow-sm" : "text-h-3e4948 hover:bg-h-ffffff hover:text-ink",
            )}
          >
            <Icon size={16} />
            {label}
          </Link>
        ))}
      </div>

      {tab === "orders" ? <DoctorOrders doctorId={id} names={names} isOwner={isOwner} today={today} /> : null}
      {tab === "prices" ? <DoctorPrices doctorId={id} /> : null}
      {tab === "account" && account ? <DoctorAccount doctorId={id} today={today} account={account} /> : null}
    </div>
  );
}

async function DoctorOrders({
  doctorId,
  names,
  isOwner,
  today,
}: {
  doctorId: string;
  names: Record<string, string>;
  isOwner: boolean;
  today: string;
}) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select(
      `id, number, patient_name, procedure_code, teeth, shade, due_date, delivered_on, status, cancelled_at${isOwner ? ", order_pricing(total_price)" : ""}`,
    )
    .eq("doctor_id", doctorId)
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = ((data ?? []) as unknown as (OrderListRow & { order_pricing?: unknown })[]).map(
    ({ order_pricing, ...row }) => ({ ...row, price: totalOf(order_pricing) }) as OrderListRow,
  );

  // المدفوع على كل طلب بعد توزيع كل دفعات الدكتور (المربوطة والعامة). الأرقام دي للمالك بس.
  const allocations = isOwner && rows.length ? await loadOrderAllocations(supabase, [doctorId]) : {};
  const rowsWithPaid: DoctorOrderRow[] = rows.map((row) => ({ ...row, paid: allocations[row.id]?.paid ?? 0 }));

  return (
    <Card className="overflow-hidden border-transparent">
      <div className="flex items-center justify-between bg-h-f1f3ff/60 px-6 py-4">
        <h2 className="text-lg font-semibold">آخر الطلبات</h2>
        {rows.length ? <span className="rounded-full bg-h-e9edff px-2.5 py-0.5 text-xs font-medium">{formatCount(rows.length, NOUNS.order)}</span> : null}
      </div>
      {rows.length ? (
        <DoctorOrdersList rows={rowsWithPaid} names={names} showPrice={isOwner} today={today} />
      ) : (
        <EmptyState title="مفيش طلبات للدكتور ده." action={{ href: `/orders/new?doctor=${doctorId}`, label: "طلب جديد" }} />
      )}
    </Card>
  );
}

async function DoctorPrices({ doctorId }: { doctorId: string }) {
  const supabase = await createClient();
  const [catalog, { data: prices }] = await Promise.all([
    getWorkTypes(),
    supabase.from("doctor_prices").select("code, price").eq("doctor_id", doctorId),
  ]);
  const byCode = Object.fromEntries((prices ?? []).map((price) => [price.code, Number(price.price)]));

  return (
    <Card className="overflow-hidden border-transparent">
      <div className="bg-h-f1f3ff/60 px-6 py-4">
        <h2 className="text-lg font-semibold">أسعار الدكتور</h2>
        <p className="mt-1 text-[13px] leading-6 text-muted">
          <span className="font-semibold text-ink">سعر المعمل الافتراضي</span>: السعر اللي بيتطبق على كل الدكاترة، وبتغيّره من
          الإعدادات ← أنواع الشغل.
          <br />
          <span className="font-semibold text-ink">سعر خاص للدكتور ده</span>: اختياري. لو كتبته بيتطبق على الدكتور ده بس بدل
          الافتراضي، ولو سبته فاضي بيتطبق الافتراضي.
        </p>
      </div>
      <SubmitForm action={savePrices} submitLabel="حفظ الأسعار" className="pb-6 [&>div:last-child]:px-6">
        <input type="hidden" name="doctor_id" value={doctorId} />
        <div className="overflow-x-auto">
          <table className="table-cards w-full border-collapse">
            <thead>
              <tr>
                <th className={thClass}>التركيبة</th>
                <th className={thClass}>سعر المعمل الافتراضي</th>
                <th className={thClass}>سعر خاص للدكتور ده (اختياري)</th>
                <th className={thClass}>اللي هيتطبق</th>
              </tr>
            </thead>
            <tbody>
              {catalog.map((item) => {
                const custom = byCode[item.code];
                return (
                  <tr key={item.code} className={trClass}>
                    <td className={`${tdClass} font-medium`}>
                      {item.name}
                      {!item.active ? <span className="ms-2 text-[13px] text-muted">(مخفي)</span> : null}
                      {custom != null ? (
                        <span className="ms-2 rounded-full bg-h-c3e7e4 px-2 py-0.5 text-[11px] font-medium text-h-486867">
                          سعر خاص
                        </span>
                      ) : null}
                    </td>
                    <td className={`${tdClass} text-muted`}>{priceLabel(item.default_price)}</td>
                    <td className={tdClass}>
                      <input
                        name={`price_${item.code}`}
                        defaultValue={custom ?? ""}
                        inputMode="decimal"
                        placeholder="فاضي = الافتراضي"
                        aria-label={`سعر خاص لـ ${item.name}`}
                        className={`${inputClass} w-40`}
                        dir="ltr"
                      />
                    </td>
                    <td className={clsx(tdClass, effectivePrice(custom ?? item.default_price) === null ? "text-warn" : "font-medium")}>
                      {priceLabel(custom ?? item.default_price)}
                      <span className="block text-[11px] font-normal text-muted">
                        {custom != null ? "سعر خاص" : "الافتراضي"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-4 px-6 text-[13px] text-muted">تغيير السعر لا يعدّل الطلبات المسجلة قبل اليوم.</p>
      </SubmitForm>
    </Card>
  );
}

function DoctorAccount({ doctorId, today, account }: { doctorId: string; today: string; account: AccountData }) {
  const lastPayment = account.payments[0];
  const cards = [
    { label: "إجمالي المفوتر", value: formatEGP(account.billed), tone: "text-brand" },
    { label: "إجمالي المدفوع", value: formatEGP(account.paid), tone: "text-h-446463" },
    {
      label: "آخر فاتورة",
      value: account.lastDelivered ? monthLabel(monthKeyOf(account.lastDelivered)) : "—",
      tone: "text-ink",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {cards.map((card) => (
          <div key={card.label} className="rounded-xl bg-h-ffffff p-5 shadow-sm">
            <p className="text-xs font-semibold text-h-6e7978">{card.label}</p>
            <p className={clsx("mt-2 text-xl font-semibold", card.tone)}>{card.value}</p>
          </div>
        ))}
      </div>

      <Card className="overflow-hidden border-transparent">
        <div className="flex items-center justify-between bg-h-f1f3ff/60 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold">آخر الدفعات</h2>
            {lastPayment ? (
              <p className="text-[13px] text-muted">
                آخر دفعة {formatEGP(lastPayment.amount)} · {formatDateAr(lastPayment.paid_on)}
              </p>
            ) : null}
          </div>
          <Link
            href={`/accounts/${doctorId}?m=${monthKeyOf(today)}`}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-active"
          >
            <Receipt size={18} />
            فتح فاتورة الشهر
          </Link>
        </div>
        {account.payments.length ? (
          <ul>
            {account.payments.slice(0, 10).map((payment) => (
              <li
                key={payment.id}
                className="flex items-center justify-between gap-3 px-6 py-3.5 text-sm transition-colors even:bg-h-f1f3ff/30 hover:bg-h-f1f3ff/70"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-full bg-h-c3e7e4 text-brand">
                    <Wallet size={17} />
                  </span>
                  <div>
                    <p className="font-medium">
                      {payment.amount < 0 ? "رد مبلغ · " : ""}
                      {METHOD_LABELS[payment.method] ?? payment.method}
                      {payment.note ? <span className="ms-2 font-normal text-muted">{payment.note}</span> : null}
                    </p>
                    <p className="text-[13px] text-h-98a2b3">{formatDateAr(payment.paid_on)}</p>
                  </div>
                </div>
                <span className="font-semibold text-h-446463">{formatEGP(payment.amount)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="مفيش دفعات متسجلة لسه." description="أول دفعة تسجّلها للدكتور هتظهر هنا." />
        )}
      </Card>
    </div>
  );
}

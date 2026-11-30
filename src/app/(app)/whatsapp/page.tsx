import { AlertTriangle, ArrowLeft, CheckCheck, Clock, MessageCircle } from "lucide-react";
import clsx from "clsx";
import { Banner, Card, EmptyState, Pill, buttonClass, tdClass, thClass, trClass } from "@/components/ui";
import { SubmitForm } from "@/components/submit-form";
import { redirect } from "next/navigation";
import { WhatsappConnect } from "@/components/whatsapp-connect";
import { requireOwner } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { hasAdminKey } from "@/lib/supabase/admin";
import { getWhatsAppAccount, getWhatsAppSettings } from "@/lib/whatsapp";
import { isMetaAppConfigured } from "@/lib/meta";
import { formatDateTimeAr } from "@/lib/domain/dates";
import {
  MESSAGE_KIND_LABELS,
  monthBalanceMessage,
  orderReadyMessage,
  orderReceivedMessage,
  withLabSignature,
  type MessageKind,
} from "@/lib/domain/messages";
import { whatsAppLink } from "@/lib/domain/phone";
import { markSent, retryMessage, saveWhatsappSettings } from "./actions";

export const metadata = { title: "الواتساب | DentKit" };

const STATUS_PILL = {
  queued: { tone: "amber", label: "في الطابور" },
  sent: { tone: "green", label: "اتبعتت" },
  failed: { tone: "red", label: "فشلت" },
} as const;

function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <span className="h-6 w-2.5 rounded-full bg-brand" />
        <h2 className="text-xl font-semibold">{children}</h2>
      </div>
      {aside}
    </div>
  );
}

// الصفحة مخفية مؤقتاً (الإرسال يدوي). الكود محفوظ، وشيل السطر ده عشان ترجع.
export default async function WhatsappPage() {
  redirect("/today");
  const ctx = await requireOwner();
  const supabase = await createClient();

  const [settings, account, { data: messages }] = await Promise.all([
    getWhatsAppSettings(supabase),
    getWhatsAppAccount(ctx.lab.id),
    supabase
      .from("whatsapp_messages")
      .select("id, kind, body, status, error, created_at, doctor:doctors(name, phone, clinic)")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const [sentRes, failedRes] = await Promise.all([
    supabase
      .from("whatsapp_messages")
      .select("id", { count: "exact", head: true })
      .eq("status", "sent")
      .gte("created_at", since),
    supabase
      .from("whatsapp_messages")
      .select("id", { count: "exact", head: true })
      .eq("status", "failed")
      .gte("created_at", since),
  ]);
  const sentCount = sentRes.count ?? 0;
  const failedCount = failedRes.count ?? 0;
  const successRate =
    sentCount + failedCount > 0 ? Math.round((sentCount / (sentCount + failedCount)) * 1000) / 10 : null;

  const metaReady = isMetaAppConfigured();
  const serviceKey = hasAdminKey();
  const connected = Boolean(account) && serviceKey;

  type Doctor = { name: string; phone: string; clinic: string | null };
  const rows = (messages ?? []) as unknown as {
    id: string;
    kind: MessageKind;
    body: string;
    status: keyof typeof STATUS_PILL;
    error: string | null;
    created_at: string;
    doctor: Doctor | Doctor[] | null;
  }[];

  const toggles = [
    {
      name: "on_order_created",
      title: "عند تسجيل الطلب",
      description: "يتبعت تأكيد استلام فوري برقم الطلب وميعاد التسليم",
      timing: "فوراً بعد حفظ الطلب",
      checked: settings.on_order_created,
      preview: orderReceivedMessage({ number: "A-1042", procedure: "تاج زيركون", dueDate: "2026-11-26" }),
    },
    {
      name: "on_ready",
      title: "عندما تصبح الحالة جاهز",
      description: "تنبيه الدكتور إن التركيبة جاهزة للتسليم",
      timing: "عند تغيير حالة الطلب إلى جاهز",
      checked: settings.on_ready,
      preview: orderReadyMessage({ number: "A-1042" }),
    },
    {
      name: "on_month_end",
      title: "في آخر يوم من الشهر، لو عليه باقي",
      description: "مطالبة مالية مهذبة بكشف الحساب الشهري والمتبقي",
      timing: "مساءً في آخر يوم من كل شهر",
      checked: settings.on_month_end,
      preview: monthBalanceMessage({ monthLabel: "نوفمبر 2026", remaining: 7400 }),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {connected ? (
        <Banner tone="ok">
          الواتساب مربوط على الرقم {account?.display_phone ?? ""}. الرسايل بتتبعت أوتوماتيك حسب الإعدادات تحت.
        </Banner>
      ) : (
        <div className="flex flex-col items-center justify-between gap-4 rounded-xl bg-h-fff9eb p-4 text-h-7a3e00 shadow-sm sm:flex-row">
          <div className="flex min-w-0 items-center gap-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-h-ffe6a5 text-h-934b00">
              <AlertTriangle size={24} />
            </span>
            <div className="flex flex-col">
              <span className="text-base font-semibold text-h-5c2d00">الإرسال التلقائي معطّل</span>
              <span>
                الواتساب مش مربوط، فالرسايل بتتحفظ في السجل ومش هتوصل للدكتور.
                {!serviceKey ? " (ناقص SUPABASE_SERVICE_ROLE_KEY في السيرفر)" : ""}
                {!metaReady ? " (ناقص إعدادات Meta في السيرفر)" : ""}
              </span>
            </div>
          </div>
          <a
            href="#connect"
            className="inline-flex h-10 shrink-0 items-center gap-1 rounded-lg bg-h-934b00 px-6 text-sm font-medium text-white shadow-sm transition-all hover:bg-h-7a3e00"
          >
            ربط الرقم الآن
            <ArrowLeft size={18} />
          </a>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* متى تتبعت الرسالة */}
        <div className="xl:col-span-8">
          <Card className="flex flex-col gap-6 border-transparent p-6">
            <SectionTitle
              aside={
                <span className="rounded-full bg-h-f1f3ff px-2 py-1 text-[13px] text-h-3e4948">
                  {toggles.filter((toggle) => toggle.checked).length} من {toggles.length} شغّالة
                </span>
              }
            >
              متى تتبعت الرسالة
            </SectionTitle>

            <SubmitForm action={saveWhatsappSettings} submitLabel="حفظ الإعدادات">
              <div className="flex flex-col gap-6">
                {toggles.map((toggle) => (
                  <div
                    key={toggle.name}
                    className="flex flex-col items-start justify-between gap-6 rounded-xl bg-h-f1f3ff/60 p-6 transition-all hover:bg-h-f1f3ff md:flex-row"
                  >
                    <div className="flex flex-1 flex-col gap-2">
                      <label className="flex cursor-pointer items-center gap-4">
                        <span className="relative inline-flex h-6 w-11 shrink-0">
                          <input
                            type="checkbox"
                            name={toggle.name}
                            defaultChecked={toggle.checked}
                            className="peer sr-only"
                          />
                          <span className="absolute inset-0 rounded-full bg-h-dbe2f9 transition-colors peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40" />
                          <span className="absolute start-0.5 top-0.5 size-5 rounded-full bg-h-ffffff shadow transition-all peer-checked:start-[22px]" />
                        </span>
                        <span className="flex flex-col">
                          <span className="text-base font-semibold">{toggle.title}</span>
                          <span className="text-[13px] text-muted">{toggle.description}</span>
                        </span>
                      </label>
                      <div className="flex items-center gap-1 ps-[60px] text-xs text-muted">
                        <Clock size={16} className="text-brand" />
                        {toggle.timing}
                      </div>
                    </div>

                    <div className="relative flex w-full flex-col gap-1 rounded-2xl bg-h-ffffff p-4 text-start shadow-sm md:w-[420px]">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-brand">{ctx.lab.name}</span>
                        <span className="text-muted">معاينة</span>
                      </div>
                      <p className="whitespace-pre-wrap text-sm leading-relaxed">
                        {withLabSignature(toggle.preview, ctx.lab.name)}
                      </p>
                      <div className="flex justify-end text-ok">
                        <CheckCheck size={16} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </SubmitForm>
          </Card>
        </div>

        {/* الربط والإحصائيات */}
        <div className="flex flex-col gap-6 xl:col-span-4">
          <span id="connect" className="-mt-6 block scroll-mt-24" />
          <Card className="flex flex-col gap-4 border-transparent p-6">
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold">ربط واتساب بزنس</span>
              <span
                className={clsx(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
                  connected ? "bg-h-ecfdf3 text-h-067647" : "bg-h-f2f4f7 text-h-475467",
                )}
              >
                <span className={clsx("size-2 rounded-full", connected ? "bg-h-067647" : "bg-h-98a2b3")} />
                {connected ? "متصل بالخدمة" : "غير متصل"}
              </span>
            </div>

            <div className="flex items-center gap-4 rounded-lg bg-h-f1f3ff p-4">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-white">
                <MessageCircle size={24} />
              </span>
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">رقم خط المعمل</span>
                <span className="text-[13px] text-muted" dir="ltr">
                  {account?.display_phone ?? "لسه مش مربوط"}
                </span>
              </div>
            </div>

            <WhatsappConnect
              appId={process.env.NEXT_PUBLIC_META_APP_ID}
              configId={process.env.NEXT_PUBLIC_META_CONFIG_ID}
              connected={connected}
              phone={account?.display_phone ?? null}
            />
          </Card>

          <Card className="flex flex-col gap-4 border-transparent p-6">
            <span className="text-base font-semibold">آخر 30 يوم</span>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-h-f1f3ff p-3">
                <p className="text-xs text-muted">اتبعتت</p>
                <p className="mt-1 text-2xl font-semibold text-ok">{sentCount}</p>
              </div>
              <div className="rounded-lg bg-h-f1f3ff p-3">
                <p className="text-xs text-muted">فشلت</p>
                <p className={clsx("mt-1 text-2xl font-semibold", failedCount > 0 && "text-danger")}>{failedCount}</p>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-h-f1f3ff p-3">
              <span className="text-xs text-muted">معدل التسليم الناجح</span>
              <span className="text-xl font-semibold text-brand">{successRate === null ? "—" : `${successRate}%`}</span>
            </div>
          </Card>
        </div>
      </div>

      {/* سجل الرسايل */}
      <Card className="flex flex-col overflow-hidden border-transparent">
        <div className="p-6">
          <SectionTitle
            aside={
              <span className="rounded-full bg-h-e9edff px-2.5 py-0.5 text-xs font-medium">
                {rows.length} {rows.length === 1 ? "سجل" : "سجلات"} حديثة
              </span>
            }
          >
            سجل الرسايل
          </SectionTitle>
        </div>

        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="table-cards w-full border-collapse">
              <thead>
                <tr>
                  <th className={thClass}>التاريخ</th>
                  <th className={thClass}>الدكتور</th>
                  <th className={thClass}>نوع الرسالة</th>
                  <th className={thClass}>النص</th>
                  <th className={thClass}>الحالة</th>
                  <th className={thClass}>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const doctor = Array.isArray(row.doctor) ? row.doctor[0] : row.doctor;
                  const pill = STATUS_PILL[row.status];
                  return (
                    <tr key={row.id} className={trClass}>
                      <td className={`${tdClass} whitespace-nowrap text-[13px] text-muted`}>
                        {formatDateTimeAr(row.created_at)}
                      </td>
                      <td className={`${tdClass} whitespace-nowrap font-medium`}>
                        {doctor?.name ?? "—"}
                        {doctor?.clinic ? (
                          <span className="ms-1 text-xs font-normal text-muted">({doctor.clinic})</span>
                        ) : null}
                      </td>
                      <td className={`${tdClass} whitespace-nowrap`}>
                        <span className="rounded-full bg-h-e9edff px-2 py-0.5 text-xs font-medium">
                          {MESSAGE_KIND_LABELS[row.kind]}
                        </span>
                      </td>
                      <td className={`${tdClass} max-w-md truncate`} title={row.body}>
                        {row.body.split("\n")[0]}
                      </td>
                      <td className={tdClass}>
                        <Pill tone={pill.tone}>{pill.label}</Pill>
                        {row.status === "failed" && row.error ? (
                          <p className="mt-1 max-w-xs text-[13px] text-danger">{row.error}</p>
                        ) : null}
                      </td>
                      <td className={tdClass}>
                        {row.status !== "sent" && doctor ? (
                          <div className="flex items-center gap-2">
                            {row.status === "failed" ? (
                              <form action={retryMessage}>
                                <input type="hidden" name="message_id" value={row.id} />
                                <button className="inline-flex h-8 items-center gap-1 rounded bg-h-ffdad6 px-2.5 text-[13px] text-h-93000a transition-all hover:bg-danger hover:text-white">
                                  إعادة الإرسال
                                </button>
                              </form>
                            ) : null}
                            <a
                              href={whatsAppLink(doctor.phone, row.body)}
                              target="_blank"
                              rel="noreferrer"
                              className={buttonClass("ghost", "sm")}
                            >
                              إرسال يدوي
                            </a>
                            <form action={markSent}>
                              <input type="hidden" name="message_id" value={row.id} />
                              <button className={buttonClass("ghost", "sm")}>تم الإرسال</button>
                            </form>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="مفيش رسايل لسه." description="الرسايل اللي بتتبعت للدكاترة هتظهر هنا." icon={MessageCircle} />
        )}

        {rows.length ? (
          <div className="bg-h-f1f3ff/40 p-4 text-[13px] text-muted">
            عرض {rows.length} من آخر الرسائل المسجلة
          </div>
        ) : null}
      </Card>
    </div>
  );
}

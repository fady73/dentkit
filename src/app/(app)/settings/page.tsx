import Link from "next/link";
import clsx from "clsx";
import { Banknote, BellRing, Building2, Globe, HardDrive, KeyRound, Link2, MapPin, Palette, Phone, Settings, Users, Wallet } from "lucide-react";
import { CLAIM_METHOD_LABELS, type ClaimMethod } from "@/lib/domain/payment-claims";
import { ConfirmButton } from "@/components/confirm-delete";
import { ThemeSwitch } from "@/components/theme-toggle";
import { Card, Field, inputClass } from "@/components/ui";
import { SubmitForm } from "@/components/submit-form";
import { PasswordField } from "@/components/password-field";
import { GeoFields } from "@/components/geo-fields";
import { requireOwner } from "@/lib/session";
import { getWorkTypes } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import {
  addWorkType,
  changeMyPassword,
  disconnectDrive,
  saveLab,
  saveNotificationSettings,
  savePaymentMethods,
  saveWorkTypes,
} from "./actions";
import { WorkTypesForm } from "@/components/work-types-form";
import { driveAccountEmail, googleDriveConfigured } from "@/lib/drive";
import { hasAdminKey } from "@/lib/supabase/admin";
import { Banner } from "@/components/ui";
import { getLabAccess } from "@/lib/plan-access";
import { hasFeature } from "@/lib/plans";
import { FeatureLock } from "@/components/feature-lock";
import { TeamPanel } from "./team-panel";
import { LabPagePanel } from "./lab-page-panel";
import { isTeamFlash } from "@/lib/team-ui";

export const metadata = { title: "الإعدادات | DentKit" };

const fieldClass = inputClass;

const TABS = [
  { key: "lab", label: "بيانات المعمل", icon: Building2, description: "الاسم والعنوان والموبايل بتظهر على الفواتير وإذن التسليم" },
  {
    key: "work",
    label: "أنواع الشغل والأسعار",
    icon: Banknote,
    description: "التركيبات اللي بتظهر في الطلب، وطريقة حسابها، وسعرها الافتراضي",
  },
  {
    key: "payments",
    label: "طرق الدفع",
    icon: Wallet,
    description: "الطرق اللي الدكتور بيحوّل بيها وبيرفع إيصالها، وتفعيل أو قفل كل طريقة",
  },
  { key: "notifications", label: "الإشعارات", icon: BellRing, description: "تذكير الدكاترة بالفلوس المتأخرة" },
  { key: "drive", label: "جوجل درايف", icon: HardDrive, description: "ملفات الطلبات بتترفع على درايف المعمل" },
  { key: "cases", label: "رابط الحالات", icon: Link2, description: "الدكتور يفتح الرابط ويبعت الحالة بنفسه" },
  {
    key: "page",
    label: "صفحة المعمل",
    icon: Globe,
    description: "صفحة عامة باسم معملك: أي دكتور (حتى لو مش عندك) يشوف خدماتك ويبعتلك طلب من غير حساب",
  },
  { key: "team", label: "الفريق", icon: Users, description: "أضف فني بإيميل وباسورد، وغيّر باسورده أو أوقفه" },
  { key: "password", label: "كلمة المرور", icon: KeyRound, description: "غيّر باسورد حسابك بنفسك" },
  { key: "appearance", label: "المظهر", icon: Palette, description: "الوضع الفاتح أو الداكن على الجهاز ده" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

// حقول كل طريقة دفع في الإعدادات (handle هو اللي بيظهر للدكتور وبيتنسخ)
const PAY_METHOD_FIELDS: {
  kind: ClaimMethod;
  hint: string;
  handleLabel: string;
  placeholder: string;
  accountName?: string;
}[] = [
  {
    kind: "instapay",
    hint: "عنوان الدفع أو الرقم",
    handleLabel: "عنوان InstaPay",
    placeholder: "اسم المستخدم أو الرقم",
    accountName: "اسم صاحب الحساب (اختياري)",
  },
  {
    kind: "vodafone_cash",
    hint: "رقم المحفظة",
    handleLabel: "رقم فودافون كاش",
    placeholder: "01012345678",
    accountName: "اسم صاحب المحفظة (اختياري)",
  },
  {
    kind: "bank_transfer",
    hint: "رقم الحساب أو IBAN",
    handleLabel: "رقم الحساب / IBAN",
    placeholder: "EG00 0000 0000 0000 0000 0000 0000",
    accountName: "اسم البنك وصاحب الحساب (اختياري)",
  },
  {
    kind: "other",
    hint: "أي طريقة تانية، والدكتور يكتب اسمها وهو بيرفع الإيصال",
    handleLabel: "اسم الطريقة",
    placeholder: "مثلًا: إيداع في فرع البنك",
  },
];

function SectionHeader({
  icon: Icon,
  title,
  description,
  aside,
}: {
  icon: React.ComponentType<{ size?: number }>;
  title: string;
  description: string;
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-t-xl border-b border-line bg-gradient-to-l from-h-f1f3ff/70 to-h-ffffff px-6 py-5">
      <div className="flex min-w-0 items-start gap-3.5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-white shadow-sm">
          <Icon size={21} />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{description}</p>
        </div>
      </div>
      {aside}
    </div>
  );
}

function Toggle({ name, defaultChecked }: { name: string; defaultChecked?: boolean }) {
  return (
    <span className="relative mt-0.5 inline-flex h-6 w-11 shrink-0">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="peer sr-only" />
      <span className="absolute inset-0 rounded-full bg-h-dbe2f9 transition-colors peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40" />
      <span className="absolute start-0.5 top-0.5 size-5 rounded-full bg-h-ffffff shadow transition-all peer-checked:start-[22px]" />
    </span>
  );
}

const DRIVE_ERRORS: Record<string, string> = {
  denied: "الربط اتلغى. لازم توافق على صلاحية درايف.",
  config: "إعدادات جوجل لسه مش موجودة على السيرفر.",
  token: "جوجل ما رجّعش تصريح الربط. جرّب تاني ووافق على الصلاحية.",
  folder: "ما قدرناش نعمل مجلد DentKit على درايف.",
  save: "الربط تم عند جوجل، بس ما اتحفظش. شغّل migration 023 في Supabase.",
  owner: "ربط درايف لصاحب المعمل بس.",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; drive?: string; reason?: string; t?: string }>;
}) {
  const { tab, drive, reason, t: teamFlash } = await searchParams;
  const ctx = await requireOwner();
  const catalog = await getWorkTypes();
  const lab = ctx.lab;
  const supabase = await createClient();
  const [{ data: notify, error: notifyError }, { data: labExtra }, payResult, access] = await Promise.all([
      supabase
        .from("notification_settings")
        .select("payment_reminders, overdue_months, repeat_days, min_balance")
        .eq("lab_id", lab.id)
        .maybeSingle(),
      // المحافظة بتتقري بشكل منفصل عشان لو migration 020 لسه ما اتنفذتش الصفحة تفضل شغّالة
      supabase.from("labs").select("governorate").eq("id", lab.id).maybeSingle(),
      supabase.from("lab_payment_methods").select("kind, handle, account_name, is_active").eq("lab_id", lab.id),
      getLabAccess(lab.id),
    ]);
  // لوحدها عشان لو 050 لسه ما اتطبقتش الصفحة تفضل شغّالة
  const { data: instructionsRow, error: instructionsError } = await supabase
    .from("labs")
    .select("payment_instructions")
    .eq("id", lab.id)
    .maybeSingle();
  const paymentInstructions = (instructionsRow as { payment_instructions?: string | null } | null)?.payment_instructions ?? "";
  const governorate = (labExtra as { governorate?: string | null } | null)?.governorate ?? "";
  const payRows = (payResult.error ? [] : (payResult.data ?? [])) as {
    kind: string;
    handle: string;
    account_name: string | null;
    is_active: boolean;
  }[];
  const activeCount = catalog.filter((item) => item.active).length;

  const driveConfigured = googleDriveConfigured() && hasAdminKey();
  const driveEmail = driveConfigured ? await driveAccountEmail(lab.id) : null;
  const activeTab: TabKey = TABS.some((t) => t.key === tab) ? (tab as TabKey) : "lab";
  const current = TABS.find((t) => t.key === activeTab)!;

  const panels: Record<TabKey, React.ReactNode> = {
    lab: (
      <SubmitForm action={saveLab} submitLabel="حفظ البيانات" className="space-y-5 p-6">
        <Field label="اسم المعمل">
          <input name="name" defaultValue={lab.name} required className={fieldClass} />
        </Field>
        <GeoFields governorateDefault={governorate} cityDefault={lab.city} />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="موبايل يظهر على الفاتورة">
            <div className="relative">
              <Phone size={18} className="pointer-events-none absolute inset-y-0 start-3 z-10 my-auto text-muted" />
              <input
                name="phone"
                defaultValue={lab.phone ?? ""}
                inputMode="tel"
                className={`${fieldClass} ps-10`}
                dir="ltr"
                placeholder="01012345678"
              />
            </div>
          </Field>
          <Field label="العنوان">
            <div className="relative">
              <MapPin size={18} className="pointer-events-none absolute inset-y-0 start-3 z-10 my-auto text-muted" />
              <input name="address" defaultValue={lab.address ?? ""} className={`${fieldClass} ps-10`} />
            </div>
          </Field>
        </div>
      </SubmitForm>
    ),

    payments: !hasFeature(access, "payment_collection") ? (
      <div className="p-6">
        <FeatureLock feature="payment_collection" labName={lab.name} current={access.plan} isOwner />
      </div>
    ) : (
      <SubmitForm action={savePaymentMethods} submitLabel="حفظ طرق الدفع" className="space-y-4 p-6">
        <p className="text-[13px] leading-relaxed text-muted">
          فعّل الطرق اللي بتستقبل بيها الدفع. الدكتور بيشوفها في حسابه وبيرفع إيصال التحويل، وانت بتأكده من صفحة
          «التحويلات». قفل أي طريقة بيخبّيها عن الدكاترة من غير ما بياناتها تتمسح.
        </p>
        {payRows.some((item) => item.is_active) ? null : (
          <p className="rounded-xl bg-h-fffaeb px-4 py-3 text-[13px] font-medium leading-6 text-warn">
            الدكاترة مش هيقدروا يرفعوا إيصالات لحد ما تفعّل طريقة دفع واحدة على الأقل.
          </p>
        )}
        <Field
          label="تعليمات للدكتور (اختياري)"
          hint={
            instructionsError
              ? "الخانة دي محتاجة تحديث قاعدة البيانات 050."
              : "بتظهر للدكتور في صفحة حسابه فوق أزرار الدفع. مثلًا: اكتب رقم الطلب في ملاحظة التحويل."
          }
        >
          <textarea
            name="payment_instructions"
            defaultValue={paymentInstructions}
            maxLength={500}
            rows={3}
            dir="auto"
            disabled={Boolean(instructionsError)}
            className={`${fieldClass} h-auto py-2.5`}
          />
        </Field>
        {PAY_METHOD_FIELDS.map((method) => {
          const row = payRows.find((item) => item.kind === method.kind);
          return (
            <div key={method.kind} className="rounded-xl border border-line p-4">
              <label className="flex cursor-pointer items-center justify-between gap-4">
                <span>
                  <span className="block font-medium">{CLAIM_METHOD_LABELS[method.kind]}</span>
                  <span className="mt-0.5 block text-[13px] text-muted">{method.hint}</span>
                </span>
                <Toggle name={`active_${method.kind}`} defaultChecked={row?.is_active ?? false} />
              </label>
              <div className={clsx("mt-3 grid grid-cols-1 gap-3", method.accountName && "md:grid-cols-2")}>
                <Field label={method.handleLabel}>
                  <input
                    name={`handle_${method.kind}`}
                    defaultValue={row?.handle ?? ""}
                    maxLength={60}
                    className={fieldClass}
                    dir={method.kind === "other" ? "auto" : "ltr"}
                    placeholder={method.placeholder}
                  />
                </Field>
                {method.accountName ? (
                  <Field label={method.accountName}>
                    <input
                      name={`account_name_${method.kind}`}
                      defaultValue={row?.account_name ?? ""}
                      maxLength={60}
                      className={fieldClass}
                      dir="auto"
                    />
                  </Field>
                ) : null}
              </div>
            </div>
          );
        })}
      </SubmitForm>
    ),

    work: <WorkTypesForm catalog={catalog} />,

    notifications: !hasFeature(access, "payment_reminders") ? (
      <div className="p-6">
        <FeatureLock feature="payment_reminders" labName={lab.name} current={access.plan} isOwner />
      </div>
    ) : notifyError ? (
      <p className="m-6 rounded-lg bg-h-fef3f2 px-4 py-3 text-sm text-h-b42318">
        لازم تشغّل migration 009 في Supabase الأول عشان الإعدادات دي تتحفظ.
      </p>
    ) : (
      <SubmitForm action={saveNotificationSettings} submitLabel="حفظ الإعدادات" className="space-y-5 p-6">
        <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-line bg-h-f9fbfb p-4 transition-colors hover:border-h-c7d0ee">
          <span>
            <span className="block font-medium">تذكير الدكتور لما يتأخر في الدفع</span>
            <span className="mt-0.5 block text-[13px] text-muted">
              إشعار على الموبايل فيه المبلغ المتأخر ولينك كشف الحساب.
            </span>
          </span>
          <Toggle name="payment_reminders" defaultChecked={notify?.payment_reminders ?? false} />
        </label>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="لو عليه فلوس متأخرة من">
            <select name="overdue_months" defaultValue={String(notify?.overdue_months ?? 1)} className={inputClass}>
              <option value="1">الشهر اللي فات</option>
              <option value="2">شهرين أو أكتر</option>
              <option value="3">3 شهور أو أكتر</option>
            </select>
          </Field>
          <Field label="كرر التذكير كل">
            <select name="repeat_days" defaultValue={String(notify?.repeat_days ?? 7)} className={inputClass}>
              <option value="3">3 أيام</option>
              <option value="7">أسبوع</option>
              <option value="14">أسبوعين</option>
              <option value="30">شهر</option>
            </select>
          </Field>
          <Field label="لو المبلغ أكبر من (ج.م)">
            <input
              name="min_balance"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              defaultValue={Number(notify?.min_balance ?? 0)}
              className={inputClass}
            />
          </Field>
        </div>

        <p className="rounded-lg bg-h-f1f3ff/60 px-4 py-3 text-[13px] leading-relaxed text-muted">
          التذكير بيتبعت الساعة 10 الصبح للدكاترة اللي فعّلوا الإشعارات من صفحة حسابهم. ابعت للدكتور لينك حسابه من صفحة
          الدكتور.
        </p>
      </SubmitForm>
    ),

    appearance: (
      <div className="p-6">
        <p className="mb-4 text-[13px] leading-relaxed text-muted">
          الاختيار بيتحفظ على الجهاز ده بس. الزرار اللي في الهيدر بيغيّر نفس الإعداد.
        </p>
        <ThemeSwitch />
      </div>
    ),

    drive: (
      <div className="space-y-4 p-6">
        <p className="leading-7 text-muted">
          صور الحالة وملفات المسح بتترفع على جوجل درايف بتاع المعمل، في مجلد اسمه DentKit. المساحة من حساب جوجل بتاعك،
          ومحدش من المعامل التانية يشوفها.
        </p>
        {!driveConfigured ? (
          <p className="rounded-lg bg-h-fffaeb px-4 py-3 text-[13px] leading-relaxed">
            الربط محتاج مفاتيح جوجل على السيرفر. بعد ما تتضاف، زر الربط هيشتغل من هنا.
          </p>
        ) : driveEmail ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-h-eef6f5 px-4 py-3">
            <p>
              مرتبط بحساب <span dir="ltr">{driveEmail}</span>
            </p>
            <form action={disconnectDrive}>
              <ConfirmButton
                title="فصل حساب جوجل درايف؟"
                description="الملفات هتفضل في الدرايف بتاعك، لكن DentKit مش هيقدر يفتحها ولا يرفع ملفات جديدة لحد ما تربط الحساب تاني."
                confirmLabel="نعم، افصل الحساب"
                className="text-sm font-medium text-danger disabled:opacity-60"
              >
                فصل الحساب
              </ConfirmButton>
            </form>
          </div>
        ) : (
          <a href="/api/google/drive/start" className="inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-medium text-white">
            اربط جوجل درايف
          </a>
        )}
      </div>
    ),

    cases: (
      <div className="space-y-4 p-6">
        <p className="text-sm leading-6 text-muted">
          كل دكتور له لينك واحد. هتلاقيه في صفحة الدكتور: نسخ، واتساب، QR، وإعادة توليد.
        </p>
        {!hasFeature(access, "doctor_intake") ? (
          <FeatureLock feature="doctor_intake" labName={lab.name} current={access.plan} isOwner />
        ) : (
          <Link href="/doctors" className="inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-medium text-white">
            صفحة الدكاترة
          </Link>
        )}
      </div>
    ),

    team: <TeamPanel flash={isTeamFlash(teamFlash) ? teamFlash : undefined} />,

    page: <LabPagePanel lab={lab} governorate={governorate || null} access={access} />,

    password: (
      <SubmitForm action={changeMyPassword} submitLabel="حفظ كلمة المرور الجديدة" className="space-y-5 p-6">
        <Field label="كلمة المرور الحالية">
          <PasswordField name="current" autoComplete="current-password" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="كلمة المرور الجديدة">
            <PasswordField name="password" autoComplete="new-password" />
          </Field>
          <Field label="تأكيد الجديدة">
            <PasswordField name="confirm" autoComplete="new-password" />
          </Field>
        </div>
      </SubmitForm>
    ),
  };

  const driveMessage = drive === "error" ? DRIVE_ERRORS[reason ?? ""] ?? "الربط ما تمش. جرّب تاني." : null;

  return (
    <div className="flex flex-col gap-6">
      {drive === "connected" ? <Banner tone="ok">جوجل درايف اتربط. الملفات الجديدة هترفع على الحساب ده.</Banner> : null}
      {driveMessage ? <Banner tone="warn">{driveMessage}</Banner> : null}
      {/* هيدر */}
      <div className="relative overflow-hidden rounded-2xl bg-brand p-6 text-white shadow-md">
        <span className="pointer-events-none absolute -end-10 -top-10 size-40 rounded-full bg-white/10" />
        <span className="pointer-events-none absolute -bottom-12 end-24 size-28 rounded-full bg-white/5" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-white/15">
              <Settings size={28} />
            </span>
            <div>
              <h1 className="text-2xl font-semibold">الإعدادات</h1>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-white/80">
                <MapPin size={14} />
                {lab.name}
                {lab.city ? ` · ${lab.city}` : ""}
              </p>
            </div>
          </div>
          <span className="rounded-full bg-white/15 px-3 py-1.5 text-sm">
            {activeCount} من {catalog.length} تركيبة ظاهرة
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* التابات: كل قسم في صفحته، والتنقل بيحصل في نفس الصفحة */}
        <aside className="no-print xl:col-span-3">
          <nav className="flex snap-x gap-2 overflow-x-auto rounded-xl border border-line bg-h-ffffff p-2 shadow-sm xl:sticky xl:top-6 xl:flex-col xl:overflow-visible">
            {TABS.map(({ key, label, icon: Icon }) => {
              const active = key === activeTab;
              return (
                <Link
                  key={key}
                  href={`/settings?tab=${key}`}
                  scroll={false}
                  aria-current={active ? "page" : undefined}
                  className={clsx(
                    "group flex h-12 shrink-0 snap-start items-center gap-3 rounded-lg px-2.5 text-[15px] transition-colors",
                    active ? "bg-brand text-white shadow-sm" : "text-h-3e4948 hover:bg-h-f1f3ff hover:text-brand",
                  )}
                >
                  <span
                    className={clsx(
                      "flex size-8 items-center justify-center rounded-lg transition-colors",
                      active ? "bg-white/20 text-white" : "bg-h-f1f3ff text-brand group-hover:bg-brand group-hover:text-white",
                    )}
                  >
                    <Icon size={17} />
                  </span>
                  <span className="whitespace-nowrap">{label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <div className="xl:col-span-9">
          <Card>
            <SectionHeader icon={current.icon} title={current.label} description={current.description} />
            {panels[activeTab]}
          </Card>
        </div>
      </div>
    </div>
  );
}

import Link from "next/link";
import {
  ArrowLeft,
  ClipboardList,
  LifeBuoy,
  PlayCircle,
  Send,
  Building2,
  HardDrive,
  Settings,
  Stethoscope,
  Tag,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Card, CardTitle, PageHeader, buttonClass } from "@/components/ui";
import { requireSession } from "@/lib/session";
import { ORDER_STATUSES, STATUS_LABELS } from "@/lib/domain/status";
import { TOUR_QUERY } from "@/lib/onboarding";
import { SETTINGS_TABS } from "@/lib/settings-tabs";
import { InstallAppButton } from "@/components/install-app-button";

// جوجل درايف: خطوات الربط وأسئلته (بتطابق تبويب "جوجل درايف" في الإعدادات وصفحة /api/google/drive)
const DRIVE_STEPS = [
  "افتح «الإعدادات» ← «جوجل درايف» واضغط «اربط جوجل درايف».",
  "اختار حساب جوجل بتاع المعمل (يفضّل حساب للمعمل نفسه، مش حساب شخصي لفني).",
  "وافق على الصلاحية. DentKit بيعمل مجلد اسمه DentKit في الدرايف ويرفع فيه بس.",
  "خلاص. من دلوقتي أي صورة أو ملف مسح ترفعه مع الطلب بيتحفظ هناك، وتفتحه من صفحة الطلب.",
];

const DRIVE_FAQ: { q: string; a: string }[] = [
  { q: "ليه درايف؟", a: "الملفات بتاعتك وفي حسابك إنت، والمساحة من جوجل. محدش من المعامل التانية يقدر يشوفها." },
  { q: "لو مربطتش درايف؟", a: "البرنامج كله شغّال عادي، بس مش هتقدر ترفع صور أو ملفات مع الطلب." },
  { q: "لو فصلت الحساب؟", a: "الملفات بتفضل في الدرايف بتاعك، لكن DentKit مش هيقدر يفتحها ولا يرفع جديد لحد ما تربطه تاني." },
];

export const metadata = { title: "إزاي أبدأ | DentKit" };

type Step = { icon: LucideIcon; title: string; body: string; href: string; action: string; optional?: boolean };

// خطوات البداية لصاحب المعمل بالترتيب، كل خطوة معاها هي ليه وفين
const OWNER_STEPS: Step[] = [
  {
    icon: Building2,
    title: "راجع بيانات المعمل",
    body: "من «الإعدادات» ← «بيانات المعمل»: الاسم والموبايل والعنوان. دول بيظهروا على الفواتير وإذن التسليم اللي بتطبعه أو تبعته للدكتور.",
    href: "/settings?tab=lab",
    action: "بيانات المعمل",
  },
  {
    icon: Stethoscope,
    title: "ضيف الدكاترة اللي بتشتغل معاهم",
    body: "من «الدكاترة» ← «إضافة دكتور». الاسم والموبايل كفاية للبداية، والباقي تكمّله بعدين. كل طلب في البرنامج لازم يبقى تبع دكتور.",
    href: "/doctors/new",
    action: "إضافة دكتور",
  },
  {
    icon: Tag,
    title: "حدّد أنواع الشغل وأسعارك",
    body: "في «الإعدادات» ← «أنواع الشغل والأسعار» بتحط السعر الافتراضي لكل نوع. ولو دكتور معين ليه سعر مختلف، افتح صفحته ← تبويب «الأسعار».",
    href: "/settings?tab=work",
    action: "أنواع الشغل",
  },
  {
    icon: HardDrive,
    title: "اربط جوجل درايف",
    body: "عشان ترفع صور الحالة وملفات المسح مع الطلب. التفاصيل تحت في «جوجل درايف».",
    href: "/settings?tab=drive",
    action: "اربط درايف",
  },
  {
    icon: ClipboardList,
    title: "سجّل أول طلب",
    body: "من «طلب جديد»: اختار الدكتور، اكتب اسم المريض، نوع الشغل، الأسنان، وميعاد التسليم. السعر بيتحسب لوحده من أسعار الدكتور.",
    href: "/orders/new",
    action: "طلب جديد",
  },
  {
    icon: Send,
    title: "ابعت للدكتور لينكه",
    body: "في صفحة كل دكتور فيه لينك خاص بيه تبعته على واتساب. منه الدكتور يتابع طلباته وحسابه ويبعتلك طلب جديد من غير ما يكلمك.",
    href: "/doctors",
    action: "الدكاترة",
    optional: true,
  },
  {
    icon: Users,
    title: "ضيف الفنيين اللي معاك",
    body: "من «الإعدادات والفريق» ← «الفريق»: ابعتله لينك دعوة على واتساب وهو يعمل حسابه بنفسه، أو اعمل حسابه بإيميل وباسورد. الفني بيشوف الطلبات ويحدّث حالتها، لكن مش بيشوف الفلوس والحسابات.",
    href: "/settings?tab=team",
    action: "الفريق",
    optional: true,
  },
];

const STATUS_HELP: Record<(typeof ORDER_STATUSES)[number], string> = {
  receive: "الشغل وصل المعمل ولسه متبدأش.",
  design: "شغالين على التصميم.",
  manufacture: "في التصنيع.",
  ready: "خلص ومستني يتسلم للدكتور.",
  delivered: "اتسلم للدكتور، وسعره اتضاف على حسابه.",
};

const FAQ: { q: string; a: string }[] = [
  {
    q: "سجلت طلب غلط، أعمل إيه؟",
    a: "افتح الطلب من «الطلبات»: تقدر تعدّل الأسنان والسعر، أو تلغيه لو مكانش المفروض يتسجل. الطلب الملغي مبيتحسبش على الدكتور.",
  },
  {
    q: "إزاي أعرف دكتور عليه كام؟",
    a: "من «الحسابات» بتشوف رصيد كل الدكاترة، أو افتح صفحة الدكتور ← تبويب «الحساب» تشوف الفواتير واللي اتدفع.",
  },
  {
    q: "الدكتور حوّل فلوس، أسجلها فين؟",
    a: "لو الدكتور رفع الإيصال من لينكه هيظهرلك في «التحويلات» تأكده بضغطة. ولو دفعلك كاش سجّلها من صفحة حسابه.",
  },
  {
    q: "إيه الطلبات المتأخرة؟",
    a: "أي طلب عدّى ميعاد تسليمه ولسه متسلمش. بتلاقيها في «نظرة عامة» وعلامة المنبه فوق.",
  },
];

function SectionStep({ step, index }: { step: Step; index: number }) {
  const Icon = step.icon;
  return (
    <li className="flex items-start gap-4 px-5 py-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-h-e6f4f3 text-brand">
        <Icon size={20} strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-medium">
          {index + 1}. {step.title}
          {step.optional ? <span className="ms-2 text-[12px] font-normal text-muted">(اختياري)</span> : null}
        </p>
        <p className="mt-1 text-sm leading-6 text-muted">{step.body}</p>
      </div>
      <Link href={step.href} className={buttonClass("secondary", "sm")}>
        {step.action}
      </Link>
    </li>
  );
}

export default async function HelpPage() {
  const ctx = await requireSession();
  const isOwner = ctx.role === "owner";

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader
        title="إزاي أبدأ"
        subtitle="كل اللي محتاج تعرفه عشان تشغّل معملك على DentKit، خطوة بخطوة."
        actions={
          <Link href={`/help?${TOUR_QUERY}=1`} className={buttonClass("primary")}>
            <PlayCircle size={18} />
            فرجني البرنامج في دقيقة
          </Link>
        }
      />

      <Card>
        <CardTitle>الفكرة في سطر</CardTitle>
        <div className="px-5 py-5">
          <ol className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {["الدكتور يبعت شغل", "تسجّله طلب", "تتابعه لحد التسليم", "يتضاف على حساب الدكتور"].map((label, index, all) => (
              <li key={label} className="flex items-center gap-2">
                <span className="rounded-lg bg-h-e6f4f3 px-3 py-2 text-brand">{label}</span>
                {index < all.length - 1 ? <ArrowLeft size={16} className="rtl-flip text-muted" /> : null}
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm leading-6 text-muted">
            يعني بدل الكشكول والحسابات على الواتساب: كل شغلانة متسجلة، عارف حالتها وميعادها، وكل دكتور حسابه جاهز في أي وقت.
          </p>
        </div>
      </Card>

      {/* التطبيق على الموبايل: بيختفي لو مفتوح من الأيقونة بالفعل (بيعرض "متثبّت") */}
      <InstallAppButton variant="card" />

      {isOwner ? (
        <Card>
          <CardTitle>ابدأ في {OWNER_STEPS.length} خطوات</CardTitle>
          <ul className="divide-y divide-line">
            {OWNER_STEPS.map((step, index) => (
              <SectionStep key={step.title} step={step} index={index} />
            ))}
          </ul>
        </Card>
      ) : (
        <Card>
          <CardTitle>شغلك كفني</CardTitle>
          <p className="px-5 py-5 text-sm leading-6 text-muted">
            من «الطلبات» بتشوف كل الشغل اللي في المعمل. افتح أي طلب وحدّث حالته أول ما تخلّص مرحلة، عشان صاحب المعمل
            والدكتور يعرفوا الطلب وصل لفين. وتقدر تسجّل طلب جديد من «طلب جديد».
          </p>
        </Card>
      )}

      {isOwner ? (
        <Card>
          <CardTitle
            aside={
              <Link href="/settings?tab=drive" className={buttonClass("secondary", "sm")}>
                <HardDrive size={16} />
                افتح الربط
              </Link>
            }
          >
            جوجل درايف: صور الحالات وملفات المسح
          </CardTitle>
          <div className="flex flex-col gap-5 px-5 py-5">
            <ol className="flex flex-col gap-3">
              {DRIVE_STEPS.map((text, index) => (
                <li key={text} className="flex items-start gap-3 text-sm leading-6">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-h-e6f4f3 text-[13px] font-semibold text-brand">
                    {index + 1}
                  </span>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
            <dl className="grid gap-3 sm:grid-cols-3">
              {DRIVE_FAQ.map((item) => (
                <div key={item.q} className="rounded-lg bg-h-f8f9fc p-3">
                  <dt className="text-[13px] font-semibold">{item.q}</dt>
                  <dd className="mt-1 text-[13px] leading-6 text-muted">{item.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Card>
      ) : null}

      {isOwner ? (
        <Card>
          <CardTitle>الإعدادات: كل حاجة فين</CardTitle>
          <ul className="grid gap-px bg-line sm:grid-cols-2">
            {SETTINGS_TABS.map(({ key, label, description, icon: Icon }) => (
              <li key={key} className="bg-h-ffffff">
                <Link href={`/settings?tab=${key}`} className="flex h-full items-start gap-3 px-5 py-4 transition-colors hover:bg-h-f9fafb">
                  <Icon size={18} className="mt-0.5 shrink-0 text-brand" />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="mt-0.5 block text-[13px] leading-5 text-muted">{description}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <CardTitle>حالات الطلب</CardTitle>
        <ul className="divide-y divide-line">
          {ORDER_STATUSES.map((status, index) => (
            <li key={status} className="flex items-center gap-4 px-5 py-3 text-sm">
              <span className="w-24 shrink-0 font-medium text-ink">
                {index + 1}. {STATUS_LABELS[status]}
              </span>
              <span className="text-muted">{STATUS_HELP[status]}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardTitle>أسئلة بتتكرر</CardTitle>
        <div className="divide-y divide-line">
          {FAQ.map((item) => (
            <details key={item.q} className="group px-5 py-4">
              <summary className="cursor-pointer list-none text-sm font-medium text-ink marker:hidden">
                <span className="me-2 inline-block text-brand transition-transform group-open:rotate-90">‹</span>
                {item.q}
              </summary>
              <p className="mt-2 ps-5 text-sm leading-6 text-muted">{item.a}</p>
            </details>
          ))}
        </div>
      </Card>

      {isOwner ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-h-ffffff px-5 py-4">
          <p className="text-sm text-muted">لسه في حاجة مش واضحة؟ كلمنا وهنساعدك تبدأ.</p>
          <div className="flex gap-2">
            <Link href="/settings" className={buttonClass("secondary", "sm")}>
              <Settings size={16} />
              الإعدادات
            </Link>
            <Link href="/support" className={buttonClass("primary", "sm")}>
              <LifeBuoy size={16} />
              الدعم الفني
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

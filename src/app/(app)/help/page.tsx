import Link from "next/link";
import {
  ArrowLeft,
  ClipboardList,
  LifeBuoy,
  PlayCircle,
  Send,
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

export const metadata = { title: "إزاي أبدأ | DentKit" };

type Step = { icon: LucideIcon; title: string; body: string; href: string; action: string; optional?: boolean };

// خطوات البداية لصاحب المعمل بالترتيب، كل خطوة معاها هي ليه وفين
const OWNER_STEPS: Step[] = [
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
    body: "من «الإعدادات والفريق» ← «الفريق» ضيف كل فني بإيميل وباسورد. الفني بيشوف الطلبات ويحدّث حالتها، لكن مش بيشوف الفلوس والحسابات.",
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

      {isOwner ? (
        <Card>
          <CardTitle>ابدأ في 5 خطوات</CardTitle>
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

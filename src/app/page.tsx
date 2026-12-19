import {
  ACTIVE_FEATURES,
  FEATURE_LABELS,
  OPEN_TO_ALL,
  TRIAL_DAYS,
  getLimit,
  hasFeature,
} from "@/lib/plans";
import {
  BellRing,
  Check,
  ClipboardList,
  Printer,
  Smartphone,
  Stethoscope,
  TrendingUp,
  Wallet,
} from "lucide-react";

import { InstallAppButton } from "@/components/install-app-button";
import { LandingMenu } from "@/components/landing-menu";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import clsx from "clsx";
import { labsBadge } from "@/lib/landing-stats";
import { redirect } from "next/navigation";

// باقة واحدة: كل المميزات المتاحة في pro
const PRO_USERS = getLimit("pro", "users");
const PLAN_ITEMS = [
  "طلبات من غير حد",
  PRO_USERS === null ? "مستخدمين من غير حد" : `المالك + ${PRO_USERS - 1} فنيين`,
  "إدارة الطلبات والدكاترة وأنواع الشغل",
  ...ACTIVE_FEATURES.filter((feature) => hasFeature("pro", feature)).map(
    (feature) => FEATURE_LABELS[feature],
  ),
  ...OPEN_TO_ALL,
];

export const metadata = {
  title: "DentKit | نظام إدارة معمل الأسنان",
  description:
    "سجّل طلبات الدكاترة، تابع التسليم، وحاسب كل دكتور آخر الشهر. نظام عربي لمعامل الأسنان، جرّبه 14 يوم مجانًا.",
};

const STEPS = [
  {
    title: "سجّل الطلب",
    text: "اختار الدكتور والتركيبة والأسنان واللون في دقيقة. السعر بيتحسب من قائمة أسعار الدكتور.",
  },
  {
    title: "تابع الشغل",
    text: "الطلب بيمشي بمراحله لحد الجاهز والتسليم، وأي طلب متأخر بيظهر لك فوراً.",
  },
  {
    title: "حاسب في آخر الشهر",
    text: "فاتورة جاهزة لكل دكتور بالمدفوع والباقي، وتعرف أرباحك بعد المصروفات.",
  },
];

const FEATURES = [
  {
    icon: ClipboardList,
    title: "طلبات منظمة",
    text: "كل طلب برقم وحالة وميعاد تسليم وخريطة أسنان، ومعاها ملفات ومرفقات المريض.",
  },
  {
    icon: Stethoscope,
    title: "بوابة للدكتور",
    text: "الدكتور يتابع طلباته وحسابه من رابط خاص بيه، من غير ما يتصل بيك كل شوية.",
  },
  {
    icon: BellRing,
    title: "إشعارات تلقائية",
    text: "الدكتور بيوصله إشعار لما طلبه يجهز، وتقدر تبعتله تذكير بالدفع في أي وقت.",
  },
  {
    icon: Wallet,
    title: "حسابات وفواتير",
    text: "كل دفعة مربوطة بطلب، وتشوف مين دفع إيه ومين عليه كام، وتطبع الفاتورة الشهرية.",
  },
  {
    icon: TrendingUp,
    title: "مصروفات وأرباح",
    text: "سجّل الإيجار والمرتبات والخامات، وشوف صافي الربح وربح كل تركيبة.",
  },
  {
    icon: Printer,
    title: "ملصقات وتقارير",
    text: "اطبع ملصق لكل طلب وتقرير شهري جاهز للطباعة أو الحفظ PDF.",
  },
];

const FAQ = [
  {
    q: "محتاج أنزّل برنامج؟",
    a: "لا. النظام بيشتغل من المتصفح على الموبايل والكمبيوتر. ولو حابب، اضغط «نزّل التطبيق» وهيتثبّت في ثواني: أيقونة على الشاشة الرئيسية، ويفتح في شباك لوحده، والإشعارات توصلك. من غير متجر ولا مساحة كبيرة.",
  },
  {
    q: "فلوسي وبيانات الدكاترة متأمنة؟",
    a: "كل معمل بياناته معزولة عن غيره، ومحدش يشوف الأسعار والحسابات غير صاحب المعمل.",
  },
  {
    q: "أقدر ألغي الاشتراك؟",
    a: "أكيد. تقدر تلغي التجديد من صفحة الاشتراك، والاشتراك بيفضل شغّال لحد آخر يوم اتدفع فيه. بعدها الحساب بيتقفل وبياناتك بتفضل محفوظة لو حبيت ترجع.",
  },
  {
    q: "التجربة المجانية بتعمل إيه بالظبط؟",
    a: "أول 14 يوم من تسجيلك بتستخدم DentKit بكل مميزاته من غير حد ومن غير بطاقة. لما التجربة تخلص الحساب بيتقفل لحد ما تشترك بـ 800 جنيه في الشهر، وكل بياناتك (الدكاترة والطلبات والحسابات) بتفضل محفوظة. ولو اشتركت قبل ما التجربة تخلص، الشهر بيبدأ بعد نهايتها.",
  },
  {
    q: "الفنيين والسكرتارية يشوفوا الأسعار؟",
    a: "لا. الأسعار والحسابات والمصروفات لصاحب المعمل بس، والباقي يشوف الطلبات والتسليم.",
  },
];

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/dentkit-logo.png" alt="" width={40} height={40} />
      <span className="text-lg font-semibold sm:text-xl">DentKit</span>
    </Link>
  );
}

export default async function LandingPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; token_hash?: string; type?: string }>;
}) {
  // لو الرابط اتفتح على الصفحة الرئيسية بدل صفحة الاستعادة (مثلاً من إيميل بيرجع لـ Site URL)
  // بنحوله لصفحة الـ callback عشان الكود يتفعّل.
  const params = await searchParams;
  if (params.code)
    redirect(
      `/auth/callback?code=${encodeURIComponent(params.code)}&next=/reset`,
    );
  if (params.token_hash && params.type) {
    redirect(
      `/auth/callback?token_hash=${encodeURIComponent(params.token_hash)}&type=${encodeURIComponent(params.type)}&next=/reset`,
    );
  }

  // عدد حقيقي من الداتابيز (معامل سجّلت طلبات)، مش رقم ثابت
  const labs = labsBadge(18);

  return (
    <div className="min-h-screen bg-h-ffffff text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-h-ffffff/90 backdrop-blur">
        <div className="relative mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm font-medium text-h-475467 md:flex">
            <a href="#how" className="hover:text-brand">
              إزاي بيشتغل
            </a>
            <a href="#features" className="hover:text-brand">
              المميزات
            </a>
            <a href="#pricing" className="hover:text-brand">
              الباقات
            </a>
            <a href="#faq" className="hover:text-brand">
              أسئلة شائعة
            </a>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <ThemeToggle />
            <Link
              href="/login"
              className="rounded-lg px-2 py-2 text-sm font-medium text-ink hover:bg-h-f2f4f7 sm:px-3"
            >
              دخول
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-brand px-3 py-2 text-[13px] font-medium text-white hover:bg-brand-active sm:px-4 sm:text-sm"
            >
              سجّل معملك
            </Link>
            <LandingMenu />
          </div>
        </div>
      </header>

      <section className="bg-gradient-to-b from-h-f1f3ff to-h-ffffff">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-20">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-h-e6f4f3 px-3 py-1 text-[13px] font-medium text-brand">
              <Smartphone size={14} />
              نظام عربي لمعامل الأسنان
            </span>
            <h1 className="mt-5 text-3xl font-semibold leading-tight sm:text-4xl md:text-5xl">
              شغل معملك منظّم،
              <br />
              <span className="text-brand">وحساب كل دكتور واضح.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-muted">
              سجّل طلبات الدكاترة، تابع التسليم، وحاسب كل دكتور آخر الشهر من
              مكان واحد. من غير ورق ولا دفاتر ولا رسايل واتساب ضايعة.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/signup"
                className="rounded-lg bg-brand px-6 py-3 text-base font-medium text-white shadow-sm hover:bg-brand-active"
              >
                جرّب 14 يوم مجانًا
              </Link>
              <a
                href="#pricing"
                className="rounded-lg border border-line bg-h-ffffff px-6 py-3 text-base font-medium hover:bg-h-f9fafb"
              >
                شوف الباقات
              </a>
            </div>
            <p className="mt-4 text-[13px] text-muted">
              من غير كارت بنكي. تقدر تبدأ في دقيقة.
            </p>
            {/* بيظهر بس لو الجهاز ينفع يثبّت التطبيق ولسه ما ثبّتهوش */}
            <InstallAppButton className="mt-4" />
            {labs ? (
              <div className="mt-6 inline-flex items-center gap-3 rounded-xl border border-line bg-h-f8f9fc px-4 py-3">
                <span className="text-2xl font-bold text-brand" dir="ltr">
                  {labs}
                </span>
                <span className="text-sm leading-5 text-h-3e4948">
                  معمل أسنان مشتركين معانا
                  <br />
                  وبيستخدموا DentKit لمتابعة شغلهم
                </span>
              </div>
            ) : null}
          </div>

          <div className="mt-10 overflow-hidden rounded-2xl border border-line bg-h-ffffff shadow-xl">
            <div className="flex items-center gap-1.5 border-b border-line bg-h-f8f9fc px-4 py-2.5">
              <span className="size-2 rounded-full bg-h-d0d5dd" />
              <span className="size-2 rounded-full bg-h-d0d5dd" />
              <span className="size-2 rounded-full bg-h-d0d5dd" />
              <span dir="ltr" className="ms-2 text-[12px] text-muted">
                dentkit.app/today
              </span>
            </div>
            <div className="overflow-x-auto">
              {/* لقطة حقيقية من صفحة اليوم. القص فوق جدول الطلبات عشان أسماء التجربة والإيميل ما يظهروش. */}
              <img
                src="/landing/today.png"
                alt="شاشة اليوم في DentKit: إجمالي الطلبات، الجاهز للتسليم، وقيد التنفيذ"
                className="h-auto w-[880px] max-w-none md:w-full"
              />
            </div>
          </div>
        </div>
      </section>

      <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
        <h2 className="text-center text-3xl font-semibold">إزاي بيشتغل؟</h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-muted">
          ثلاث خطوات بسيطة من استلام الطلب لحد الحساب.
        </p>
        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="rounded-2xl border border-line bg-h-ffffff p-6"
            >
              <span className="flex size-10 items-center justify-center rounded-full bg-brand text-lg font-semibold text-white">
                {index + 1}
              </span>
              <h3 className="mt-4 text-lg font-semibold">{step.title}</h3>
              <p className="mt-2 leading-7 text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="features" className="scroll-mt-20 bg-h-f8f9fc">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-center text-3xl font-semibold">
            كل اللي محتاجه معملك
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-muted">
            متصمم لمعامل الأسنان بالذات، بمصطلحاتكم وطريقة شغلكم.
          </p>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div
                key={title}
                className="rounded-2xl bg-h-ffffff p-6 shadow-sm"
              >
                <span className="flex size-11 items-center justify-center rounded-xl bg-h-e6f4f3 text-brand">
                  <Icon size={22} />
                </span>
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mt-2 leading-7 text-muted">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="pricing"
        className="mx-auto max-w-5xl scroll-mt-20 px-5 py-16"
      >
        <h2 className="text-center text-3xl font-semibold">
          باقة واحدة، كل المميزات
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-muted">
          جرّب DentKit {TRIAL_DAYS} يوم ببلاش بكل المميزات ومن غير بطاقة. لو
          عجبك، اشترك وكمّل ببياناتك زي ما هي.
        </p>
        <div className="mt-10 overflow-hidden rounded-2xl border border-brand bg-h-ffffff shadow-md ring-1 ring-brand/20">
          <div className="h-1 bg-brand" />
          <div className="grid gap-8 p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:p-8">
            <div className="flex flex-col gap-4">
              <span className="w-fit rounded-full bg-h-e6f4f3 px-3 py-1 text-[12px] font-semibold text-brand">
                أول {TRIAL_DAYS} يوم مجانًا
              </span>
              <p className="flex items-baseline gap-1.5">
                <span className="text-4xl font-bold tracking-tight">800</span>
                <span className="font-semibold">جنيه</span>
                <span className="text-sm text-muted">/ شهريًا بعد التجربة</span>
              </p>
              <p className="text-[13px] leading-6 text-muted">
                بعد الـ{TRIAL_DAYS} يوم الحساب بيتقفل لحد ما تشترك، وبياناتك
                بتفضل محفوظة. مثال الدفع بالبطاقة: 800 + 23.08 رسوم معالجة =
                823.08 جنيه، والرسوم النهائية بتظهر قبل الدفع.
              </p>
              <Link
                href="/signup"
                className="mt-auto rounded-lg bg-brand px-4 py-3 text-center text-base font-medium text-white hover:bg-brand-active"
              >
                ابدأ تجربة {TRIAL_DAYS} يوم مجانًا
              </Link>
            </div>
            <ul className="grid content-start gap-2.5 text-sm leading-6 sm:grid-cols-2">
              {PLAN_ITEMS.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check size={16} className="mt-1 shrink-0 text-brand" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="faq" className="scroll-mt-20 bg-h-f8f9fc">
        <div className="mx-auto max-w-3xl px-5 py-16">
          <h2 className="text-center text-3xl font-semibold">أسئلة شائعة</h2>
          <div className="mt-8 flex flex-col gap-3">
            {FAQ.map((item) => (
              <details
                key={item.q}
                className="group rounded-xl bg-h-ffffff p-5 shadow-sm"
              >
                <summary className="cursor-pointer list-none text-base font-semibold marker:hidden">
                  {item.q}
                </summary>
                <p className="mt-3 leading-7 text-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="rounded-3xl bg-brand px-6 py-12 text-center text-white">
          <h2 className="text-3xl font-semibold">جاهز تنظّم معملك؟</h2>
          <p className="mx-auto mt-3 max-w-xl text-white/80">
            سجّل دلوقتي وابدأ تسجّل أول طلب في أقل من دقيقة.
          </p>
          <Link
            href="/signup"
            className="mt-7 inline-block rounded-lg bg-h-ffffff px-7 py-3 text-base font-medium text-brand hover:bg-h-f1f3ff"
          >
            سجّل معملك
          </Link>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted">
          <Logo />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/privacy" className="hover:text-brand">
              سياسة الخصوصية
            </Link>
            <Link href="/terms" className="hover:text-brand">
              الشروط والأحكام
            </Link>
            <Link href="/login" className="hover:text-brand">
              دخول
            </Link>
            <a
              href="https://www.facebook.com/DentKit2/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-brand"
            >
              فيسبوك
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

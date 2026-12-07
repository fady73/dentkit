import Link from "next/link";
import { redirect } from "next/navigation";
import clsx from "clsx";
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
import { LandingMenu } from "@/components/landing-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { FEATURE_LABELS, OPEN_TO_ALL, PLANS, featuresOf, planHighlights } from "@/lib/plans";
import { CONTACT_WHATSAPP } from "@/lib/plan-upgrade";
import { whatsAppLink } from "@/lib/domain/phone";

// مقارنة مميزات بس (من غير أسعار ولا منافسين)
const COMPARE_ROWS = [
  "payment_collection",
  "payment_reminders",
  "doctor_intake",
  "lab_public_page",
  "doctor_order_details",
  "doctor_push",
  "lab_notifications",
  "daily_summary",
  "expenses",
  "net_profit",
] as const;

export const metadata = {
  title: "DentKit | نظام إدارة معمل الأسنان",
  description:
    "سجّل طلبات الدكاترة، تابع التسليم، وحاسب كل دكتور آخر الشهر. نظام عربي لمعامل الأسنان بباقات اشتراك مرنة.",
};

const STEPS = [
  { title: "سجّل الطلب", text: "اختار الدكتور والتركيبة والأسنان واللون في دقيقة. السعر بيتحسب من قائمة أسعار الدكتور." },
  { title: "تابع الشغل", text: "الطلب بيمشي بمراحله لحد الجاهز والتسليم، وأي طلب متأخر بيظهر لك فوراً." },
  { title: "حاسب في آخر الشهر", text: "فاتورة جاهزة لكل دكتور بالمدفوع والباقي، وتعرف أرباحك بعد المصروفات." },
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
    a: "لا. النظام بيشتغل من المتصفح على الموبايل والكمبيوتر، وتقدر تضيفه على شاشة الموبايل زي أي تطبيق.",
  },
  {
    q: "فلوسي وبيانات الدكاترة متأمنة؟",
    a: "كل معمل بياناته معزولة عن غيره، ومحدش يشوف الأسعار والحسابات غير صاحب المعمل.",
  },
  {
    q: "أقدر أغيّر الباقة أو ألغي الاشتراك؟",
    a: "أكيد. تقدر ترقّي باقتك في أي وقت، ولو عايز تلغي التجديد تقدر تعمل ده من صفحة الاشتراك، والاشتراك بيفضل شغّال لحد آخر يوم اتدفع فيه. وبياناتك بتفضل محفوظة.",
  },
  {
    q: "باقة التجربة بتعمل إيه بالظبط؟",
    a: "5 طلبات كل 30 يوم، ومستخدم واحد (صاحب المعمل). استقبال الطلبات من الدكتور وتفاصيل الطلب والتحصيل والإشعارات والمصروفات بتتفتح في الباقة المدفوعة. لما توصل 5 طلبات في الـ30 يوم، مش هتقدر تضيف طلب جديد لحد ما الفترة تتجدد أو لحد ما ترقّي. الفترة بتبدأ من يوم تسجيلك وبتتكرر كل 30 يوم.",
  },
  {
    q: "لو عملت طلب غلط هل يتحسب على الباقة؟",
    a: "أيوه، الطلب بيتحسب في العداد حتى لو اتلغى، عشان الإلغاء ما يرجّعش الخانة. ولو الطلب اتعمل غلط فعلاً، كلمنا وهنمسحه لك نهائياً.",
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
  if (params.code) redirect(`/auth/callback?code=${encodeURIComponent(params.code)}&next=/reset`);
  if (params.token_hash && params.type) {
    redirect(
      `/auth/callback?token_hash=${encodeURIComponent(params.token_hash)}&type=${encodeURIComponent(params.type)}&next=/reset`,
    );
  }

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
            <Link href="/login" className="rounded-lg px-2 py-2 text-sm font-medium text-ink hover:bg-h-f2f4f7 sm:px-3">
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
              سجّل طلبات الدكاترة، تابع التسليم، وحاسب كل دكتور آخر الشهر من مكان واحد. من غير ورق ولا دفاتر ولا رسايل
              واتساب ضايعة.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/signup"
                className="rounded-lg bg-brand px-6 py-3 text-base font-medium text-white shadow-sm hover:bg-brand-active"
              >
                ابدأ بتجربة المعمل
              </Link>
              <a
                href="#pricing"
                className="rounded-lg border border-line bg-h-ffffff px-6 py-3 text-base font-medium hover:bg-h-f9fafb"
              >
                شوف الباقات
              </a>
            </div>
            <p className="mt-4 text-[13px] text-muted">من غير كارت بنكي. تقدر تبدأ في دقيقة.</p>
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
        <p className="mx-auto mt-3 max-w-2xl text-center text-muted">ثلاث خطوات بسيطة من استلام الطلب لحد الحساب.</p>
        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="rounded-2xl border border-line bg-h-ffffff p-6">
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
          <h2 className="text-center text-3xl font-semibold">كل اللي محتاجه معملك</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-muted">
            متصمم لمعامل الأسنان بالذات، بمصطلحاتكم وطريقة شغلكم.
          </p>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-2xl bg-h-ffffff p-6 shadow-sm">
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

      <section id="pricing" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-16">
        <h2 className="text-center text-3xl font-semibold">باقات الاشتراك</h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-muted">
          ابدأ بباقة التجربة، وارتقي لما معملك يكبر. اختار الباقة المناسبة لحجم معملك.
        </p>
        <div className="mt-10 grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {PLANS.filter((plan) => plan.key === "trial" || plan.key === "pro").map((plan) => (
            <div
              key={plan.key}
              className={clsx(
                "flex flex-col rounded-2xl border p-5",
                plan.key === "pro" ? "border-brand bg-h-eef6f5 shadow-md" : "border-line bg-h-ffffff shadow-sm",
              )}
            >
              <div className="flex min-h-7 items-center justify-between gap-2">
                <h3 className="text-lg font-semibold">{plan.key === "trial" ? "مجانية" : "الباقة المدفوعة"}</h3>
                {plan.key === "pro" ? (
                  <span className="shrink-0 rounded-full bg-brand px-2.5 py-1 text-[11px] font-medium text-white">
                    الأكثر اختياراً
                  </span>
                ) : null}
              </div>
              <p className="mt-1 min-h-10 text-[13px] leading-5 text-muted">
                {plan.key === "trial" ? "للبدء مجانًا" : "كل المميزات بـ 800 جنيه شهريًا + رسوم الدفع"}
              </p>
              {plan.key === "pro" ? (
                <p className="mt-1 text-[12px] leading-5 text-muted">مثال البطاقة: 800 + 23.08 رسوم معالجة = 823.08 جنيه. الرسوم النهائية تظهر قبل الدفع.</p>
              ) : null}
              <div className="mt-4 flex flex-1 flex-col gap-4 border-t border-line/80 pt-4 text-[13px] leading-5">
                <ul className="flex flex-col gap-2">
                  {planHighlights(plan)
                    .filter((item) => !item.soon)
                    .map((item) => (
                      <li key={item.text} className="flex items-start gap-2">
                        <Check size={16} className="mt-0.5 shrink-0 text-brand" />
                        <span>{item.text}</span>
                      </li>
                    ))}
                </ul>
                {planHighlights(plan).some((item) => item.soon) ? (
                  <div className="rounded-lg bg-h-fffaeb/70 p-3">
                    <p className="mb-1.5 text-[12px] font-semibold text-warn">جاي قريب</p>
                    <ul className="flex flex-col gap-1 text-muted">
                      {planHighlights(plan)
                        .filter((item) => item.soon)
                        .map((item) => (
                          <li key={item.text} className="flex items-start gap-2">
                            <span className="mt-2 size-1 shrink-0 rounded-full bg-h-98a2b3" />
                            <span>{item.text}</span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : null}
              </div>
              {plan.contact ? (
                <a
                  href={whatsAppLink(CONTACT_WHATSAPP, `عايز أعرف أكتر عن باقة «${plan.name}» في DentKit.`)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-5 rounded-lg border border-line bg-h-ffffff px-4 py-2.5 text-center text-sm font-medium hover:bg-h-f9fafb"
                >
                  تواصل معانا
                </a>
              ) : (
                <Link
                  href={plan.key === "pro" ? "/signup?next=%2Fsubscription%3Fcheckout%3Dpro" : "/signup"}
                  className={clsx(
                    "mt-5 rounded-lg px-4 py-2.5 text-center text-sm font-medium",
                    plan.key === "pro"
                      ? "bg-brand text-white hover:bg-brand-active"
                      : "border border-line bg-h-ffffff hover:bg-h-f9fafb",
                  )}
                >
                  {plan.key === "trial" ? "ابدأ مجانًا" : "سجّل واشترك بـ 800 جنيه + رسوم الدفع"}
                </Link>
              )}
            </div>
          ))}
        </div>
      </section>

      <section id="compare" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
        <div className="text-center">
          <span className="inline-flex rounded-full bg-h-e6f4f3 px-3 py-1 text-[12px] font-semibold text-brand">مقارنة واضحة</span>
          <h2 className="mt-3 text-3xl font-semibold">ما الذي ستحصل عليه في كل باقة؟</h2>
          <p className="mx-auto mt-3 max-w-2xl text-muted">ابدأ بالأساسيات مجانًا، وانتقل للباقة المدفوعة عندما تحتاج أن تدير المعمل بشكل كامل.</p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-line bg-h-ffffff p-5">
            <p className="text-sm font-semibold">المجانية</p>
            <p className="mt-2 text-2xl font-bold">5 طلبات <span className="text-sm font-normal text-muted">كل 30 يوم</span></p>
            <p className="mt-2 text-[13px] leading-6 text-muted">لمستخدم واحد وإدارة الطلبات والدكاترة الأساسية.</p>
          </div>
          <div className="rounded-2xl border border-brand bg-h-eef6f5 p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-brand">الباقة المدفوعة</p>
              <span className="rounded-full bg-brand px-2.5 py-1 text-[11px] font-medium text-white">800 جنيه / شهريًا</span>
            </div>
            <p className="mt-2 text-2xl font-bold">طلبات بدون حد <span className="text-sm font-normal text-muted">وحتى 5 مستخدمين</span></p>
            <p className="mt-2 text-[13px] leading-6 text-muted">كل أدوات استقبال الطلبات والتحصيل والإشعارات والحسابات.</p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[13px] text-muted">
          <span>مفتوح في كل الباقات:</span>
          {OPEN_TO_ALL.map((item) => (
            <span key={item} className="rounded-full border border-line bg-h-ffffff px-3 py-1.5">{item}</span>
          ))}
        </div>

        <div className="mt-8 overflow-x-auto rounded-2xl border border-line bg-h-ffffff shadow-sm">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="bg-h-f8f9fc text-start">
                <th className="px-5 py-4 text-start font-semibold">المميزات التي تفتح مع الترقية</th>
                {PLANS.filter((plan) => plan.key === "trial" || plan.key === "pro").map((plan) => (
                  <th key={plan.key} className={clsx("px-4 py-4 text-center font-semibold", plan.key === "pro" && "text-brand")}>
                    {plan.key === "trial" ? "المجانية" : "المدفوعة"}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARE_ROWS.map((feature) => (
                <tr key={feature} className="border-t border-line">
                  <td className="px-5 py-3.5 font-medium">{FEATURE_LABELS[feature]}</td>
                  {PLANS.filter((plan) => plan.key === "trial" || plan.key === "pro").map((plan) => (
                    <td key={plan.key} className="px-4 py-3.5 text-center">
                      {featuresOf(plan.key).has(feature) ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-h-e6f4f3 px-2.5 py-1 text-[12px] font-medium text-brand">
                          <Check size={14} aria-hidden /> متاحة
                        </span>
                      ) : (
                        <span className="text-[12px] text-muted">غير متاحة</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-center text-[13px] text-muted">الرسوم النهائية للدفع تظهر لك بوضوح قبل تأكيد الاشتراك.</p>
      </section>

      <section id="faq" className="scroll-mt-20 bg-h-f8f9fc">
        <div className="mx-auto max-w-3xl px-5 py-16">
          <h2 className="text-center text-3xl font-semibold">أسئلة شائعة</h2>
          <div className="mt-8 flex flex-col gap-3">
            {FAQ.map((item) => (
              <details key={item.q} className="group rounded-xl bg-h-ffffff p-5 shadow-sm">
                <summary className="cursor-pointer list-none text-base font-semibold marker:hidden">{item.q}</summary>
                <p className="mt-3 leading-7 text-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="rounded-3xl bg-brand px-6 py-12 text-center text-white">
          <h2 className="text-3xl font-semibold">جاهز تنظّم معملك؟</h2>
          <p className="mx-auto mt-3 max-w-xl text-white/80">سجّل دلوقتي وابدأ تسجّل أول طلب في أقل من دقيقة.</p>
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
            <a href="https://www.facebook.com/DentKit2/" target="_blank" rel="noreferrer" className="hover:text-brand">
              فيسبوك
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

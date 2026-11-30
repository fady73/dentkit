import clsx from "clsx";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Clock,
  MapPin,
  MessageCircle,
  PackageCheck,
  Phone,
  ShieldCheck,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { whatsAppLink } from "@/lib/domain/phone";
import {
  DAY_NAMES,
  formatStartPrice,
  formatTime12,
  openState,
  themeVars,
  type PublicLabPage,
} from "@/lib/lab-page";

type Props = {
  page: PublicLabPage;
  /** فورم الطلب (أو null لو الاستقبال مقفول) */
  form?: React.ReactNode;
  /** frame = معاينة جوه الإعدادات (من غير شريط ثابت ولا ارتفاع شاشة كاملة) */
  mode?: "public" | "frame";
  /** شريط فوق الصفحة (معاينة المالك) */
  banner?: React.ReactNode;
};

export function labInitial(name: string): string {
  const word = name.replace(/^معمل\s+/, "").trim();
  return (word.length > 3 ? word.replace(/^ال/, "") : word).charAt(0) || "م";
}

export function LabLogo({ page, size = "lg" }: { page: Pick<PublicLabPage, "name" | "logoUrl">; size?: "md" | "lg" }) {
  const box = size === "lg" ? "size-16 @3xl:size-20 rounded-2xl text-2xl @3xl:text-3xl" : "size-11 rounded-xl text-lg";
  if (page.logoUrl) {
    return (
      <span className={clsx("block shrink-0 overflow-hidden bg-white shadow-lg ring-4 ring-white/25", box)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={page.logoUrl} alt={`شعار ${page.name}`} className="size-full object-cover" />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={clsx(
        "flex shrink-0 items-center justify-center bg-white/95 font-bold text-[var(--lp-accent)] shadow-lg ring-4 ring-white/25",
        box,
      )}
    >
      {labInitial(page.name)}
    </span>
  );
}

function SectionTitle({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="mb-5 @3xl:mb-7">
      <p className="text-[13px] font-semibold text-[var(--lp-accent)]">{eyebrow}</p>
      <h2 className="mt-1 text-[22px] font-bold leading-tight text-slate-900 @3xl:text-[28px]">{title}</h2>
      {text ? <p className="mt-2 max-w-2xl text-[15px] leading-7 text-slate-600">{text}</p> : null}
    </div>
  );
}

const STEPS = [
  { icon: ClipboardList, title: "ابعت تفاصيل الحالة", text: "اختار الشغل والأسنان واللون، وارفع صور لو حابب. من غير حساب ولا تسجيل." },
  { icon: Stethoscope, title: "الطلب بينزل في شغل المعمل", text: "طلبك بيتسجل عندنا على طول، ولو فيه تفصيلة ناقصة هنكلمك على موبايلك." },
  { icon: PackageCheck, title: "تستلم شغلك في ميعاده", text: "أول ما تبعت هتاخد لينك خاص تتابع منه الشغل وصل لفين لحد التسليم." },
];

export function LabPageView({ page, form, mode = "public", banner }: Props) {
  const place = [page.city, page.governorate].filter(Boolean).join("، ");
  const hoursState = page.hours ? openState(page.hours) : null;
  const waText = `السلام عليكم، عايز أستفسر من ${page.name}`;
  const mapsUrl = page.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([page.address, place].filter(Boolean).join("، "))}`
    : null;
  const showForm = page.canRequest && Boolean(form);
  const framed = mode === "frame";

  return (
    <div
      className={clsx("lp-root @container relative bg-[#f7f8fa] text-slate-900", !framed && "min-h-screen pb-24 @3xl:pb-0")}
      style={themeVars(page.theme) as React.CSSProperties}
    >
      {banner}

      {/* ===== الهيدر ===== */}
      <header className="relative isolate overflow-hidden bg-[linear-gradient(140deg,var(--lp-from)_0%,var(--lp-via)_55%,var(--lp-to)_120%)] text-white">
        <span className="pointer-events-none absolute -end-24 -top-24 size-72 rounded-full bg-white/10 blur-2xl" />
        <span className="pointer-events-none absolute -bottom-32 -start-16 size-80 rounded-full bg-[var(--lp-to)]/40 blur-3xl" />
        <svg
          aria-hidden
          className="pointer-events-none absolute inset-0 size-full opacity-[0.07]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="lp-dots" width="22" height="22" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.6" fill="white" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#lp-dots)" />
        </svg>

        <div className="relative mx-auto max-w-5xl px-5 pb-20 pt-7 @3xl:px-8 @3xl:pb-28 @3xl:pt-12">
          <div className="flex items-center gap-4">
            <LabLogo page={page} />
            <div className="min-w-0">
              <h1 className="text-[26px] font-bold leading-tight tracking-tight @3xl:text-[40px]">{page.name}</h1>
              {place ? (
                <p className="mt-1 flex items-center gap-1.5 text-[14px] text-white/80">
                  <MapPin size={15} className="shrink-0" />
                  {place}
                </p>
              ) : null}
            </div>
          </div>

          <p className="mt-6 max-w-2xl text-[19px] font-semibold leading-8 @3xl:text-[24px] @3xl:leading-10">
            {page.tagline ?? "معمل أسنان بيهتم بالتفاصيل، وشغله بيوصل في ميعاده."}
          </p>

          <ul className="mt-5 flex flex-wrap gap-2 text-[13px]">
            {[
              "من غير حساب ولا تسجيل",
              hoursState?.open ? hoursState.label : "بنرد على الطلبات بسرعة",
              "تتابع طلبك بلينك خاص",
            ].map((item) => (
              <li
                key={item}
                suppressHydrationWarning
                className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1.5 ring-1 ring-white/20 backdrop-blur"
              >
                <CheckCircle2 size={14} className="text-white/90" />
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-7 flex flex-wrap gap-3">
            {showForm ? (
              <a
                href="#request"
                className="inline-flex h-12 items-center gap-2 rounded-2xl bg-white px-6 text-[15px] font-bold text-[var(--lp-accent)] shadow-xl shadow-black/15 transition hover:-translate-y-0.5 hover:shadow-2xl"
              >
                ابعت طلب دلوقتي
                <ArrowLeft size={18} />
              </a>
            ) : null}
            {page.whatsapp ? (
              <a
                href={whatsAppLink(page.whatsapp, waText)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-12 items-center gap-2 rounded-2xl bg-white/12 px-5 text-[15px] font-semibold text-white ring-1 ring-white/30 backdrop-blur transition hover:bg-white/20"
              >
                <MessageCircle size={18} />
                واتساب
              </a>
            ) : null}
            {page.phone ? (
              <a
                href={`tel:${page.phone}`}
                className="inline-flex h-12 items-center gap-2 rounded-2xl bg-white/12 px-5 text-[15px] font-semibold text-white ring-1 ring-white/30 backdrop-blur transition hover:bg-white/20"
              >
                <Phone size={18} />
                اتصال
              </a>
            ) : null}
          </div>
        </div>
      </header>

      <main className="relative mx-auto -mt-12 max-w-5xl px-4 @3xl:-mt-16 @3xl:px-8">
        {/* ===== شريط معلومات سريع ===== */}
        <section className="grid gap-px overflow-hidden rounded-3xl bg-slate-200/70 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.25)] ring-1 ring-slate-200/70 @2xl:grid-cols-3">
          <InfoTile icon={Clock} title="المواعيد">
            {hoursState ? (
              <span suppressHydrationWarning className={hoursState.open ? "text-emerald-700" : "text-slate-600"}>
                {hoursState.label}
              </span>
            ) : (
              "كلّمنا نحدد ميعاد"
            )}
          </InfoTile>
          <InfoTile icon={MapPin} title="المكان">
            {page.address ?? (place || "التوصيل والاستلام بالاتفاق")}
          </InfoTile>
          <InfoTile icon={ShieldCheck} title="طلبك في أمان">
            بياناتك بتوصل للمعمل بس، ومحدش تاني يشوفها.
          </InfoTile>
        </section>

        {page.description ? (
          <section className="lp-rise mt-10 rounded-3xl bg-white p-6 ring-1 ring-slate-200/70 @3xl:mt-14 @3xl:p-8">
            <SectionTitle eyebrow="عن المعمل" title={`أهلاً بيك في ${page.name}`} />
            <p className="whitespace-pre-line text-[15px] leading-8 text-slate-700">{page.description}</p>
          </section>
        ) : null}

        {/* ===== الخدمات ===== */}
        {page.services.length ? (
          <section className="mt-10 @3xl:mt-14">
            <SectionTitle eyebrow="شغلنا" title="الخدمات اللي بنقدمها" text="اختار اللي محتاجه من فورم الطلب تحت، وهنأكد معاك التفاصيل." />
            <ul className="grid grid-cols-1 gap-3 @md:grid-cols-2 @3xl:grid-cols-3">
              {page.services.map((service) => (
                <li
                  key={service.id}
                  className="group flex items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200/80 transition hover:-translate-y-0.5 hover:shadow-lg hover:ring-[var(--lp-border)]"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--lp-soft)] text-[var(--lp-accent)]">
                    <Sparkles size={19} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-900">{service.name}</span>
                    {service.note ? <span className="mt-0.5 block text-[13px] leading-6 text-slate-500">{service.note}</span> : null}
                    {service.priceFrom !== null ? (
                      <span className="mt-2 inline-flex rounded-full bg-[var(--lp-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--lp-accent)]">
                        {formatStartPrice(service.priceFrom)}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* ===== إزاي بتشتغل ===== */}
        <section className="mt-10 @3xl:mt-14">
          <SectionTitle eyebrow="بسيطة" title="الطلب في 3 خطوات" />
          <ol className="grid gap-3 @2xl:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="relative rounded-2xl bg-white p-5 ring-1 ring-slate-200/80">
                <span className="absolute end-4 top-4 text-[40px] font-bold leading-none text-[var(--lp-soft)]">{index + 1}</span>
                <span className="relative flex size-11 items-center justify-center rounded-xl bg-[var(--lp-accent)] text-white shadow-md">
                  <Icon size={21} />
                </span>
                <p className="relative mt-4 font-bold text-slate-900">{title}</p>
                <p className="relative mt-1 text-[14px] leading-7 text-slate-600">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ===== الفورم ===== */}
        <section id="request" className="mt-10 scroll-mt-6 @3xl:mt-14">
          {showForm ? (
            <div className="overflow-hidden rounded-3xl bg-white shadow-[0_24px_60px_-28px_rgba(15,23,42,0.35)] ring-1 ring-slate-200/80">
              <div className="border-b border-slate-100 bg-[linear-gradient(180deg,var(--lp-soft),#ffffff)] px-5 py-6 @3xl:px-8">
                <p className="text-[13px] font-semibold text-[var(--lp-accent)]">طلب جديد</p>
                <h2 className="mt-1 text-[22px] font-bold text-slate-900 @3xl:text-[26px]">ابعت طلبك لـ {page.name}</h2>
                <p className="mt-2 max-w-2xl text-[15px] leading-7 text-slate-600">
                  {page.intro ?? "املا البيانات الأساسية بس، والطلب هينزل في شغل المعمل على طول. لو فيه تفصيلة ناقصة المعمل هيكلمك."}
                </p>
              </div>
              <div className="px-4 py-5 @3xl:px-8 @3xl:py-7">{form}</div>
            </div>
          ) : (
            <div className="rounded-3xl bg-white p-6 text-center ring-1 ring-slate-200/80 @3xl:p-10">
              <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[var(--lp-soft)] text-[var(--lp-accent)]">
                <MessageCircle size={26} />
              </span>
              <h2 className="mt-4 text-xl font-bold text-slate-900">الطلبات من الصفحة متوقفة مؤقتًا</h2>
              <p className="mx-auto mt-2 max-w-md text-[15px] leading-7 text-slate-600">
                تقدر تكلّم المعمل مباشرة على الواتساب أو التليفون وهيساعدك.
              </p>
              {page.whatsapp ? (
                <a
                  href={whatsAppLink(page.whatsapp, waText)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-5 inline-flex h-12 items-center gap-2 rounded-2xl bg-[var(--lp-accent)] px-6 font-bold text-white transition hover:bg-[var(--lp-accent-hover)]"
                >
                  <MessageCircle size={18} />
                  كلّمنا على واتساب
                </a>
              ) : null}
            </div>
          )}
        </section>

        {/* ===== المواعيد والتواصل ===== */}
        {page.hours || page.address || page.phone || page.whatsapp ? (
          <section className="mt-10 grid gap-4 @3xl:mt-14 @3xl:grid-cols-5">
            {page.hours ? (
              <div className="rounded-3xl bg-white p-5 ring-1 ring-slate-200/80 @3xl:col-span-3 @3xl:p-7">
                <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
                  <Clock size={19} className="text-[var(--lp-accent)]" />
                  مواعيد الشغل
                </h2>
                <ul className="flex flex-col gap-1 text-[14px]">
                  {page.hours.map((day, index) => {
                    const today = hoursState?.day === index;
                    return (
                      <li
                        key={DAY_NAMES[index]}
                        suppressHydrationWarning
                        className={clsx(
                          "flex items-center justify-between rounded-xl px-3 py-2.5",
                          today ? "bg-[var(--lp-soft)] font-semibold text-[var(--lp-accent)]" : "text-slate-700",
                        )}
                      >
                        <span>
                          {DAY_NAMES[index]}
                          {today ? <span className="ms-2 text-[12px] font-medium">(النهارده)</span> : null}
                        </span>
                        <span className={day.closed ? "text-slate-400" : ""} dir={day.closed ? undefined : "rtl"}>
                          {day.closed ? "إجازة" : `${formatTime12(day.open)} – ${formatTime12(day.close)}`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            <div
              className={clsx(
                "flex flex-col gap-3 rounded-3xl bg-white p-5 ring-1 ring-slate-200/80 @3xl:p-7",
                page.hours ? "@3xl:col-span-2" : "@3xl:col-span-5",
              )}
            >
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <Phone size={19} className="text-[var(--lp-accent)]" />
                تواصل معانا
              </h2>
              {page.address ? (
                <p className="flex items-start gap-2 text-[14px] leading-7 text-slate-700">
                  <MapPin size={17} className="mt-1 shrink-0 text-slate-400" />
                  <span>
                    {page.address}
                    {place ? <span className="block text-slate-500">{place}</span> : null}
                  </span>
                </p>
              ) : null}
              <div className="mt-auto flex flex-col gap-2 pt-2">
                {page.whatsapp ? (
                  <a
                    href={whatsAppLink(page.whatsapp, waText)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#25d366] font-semibold text-white transition hover:brightness-95"
                  >
                    <MessageCircle size={18} />
                    واتساب
                  </a>
                ) : null}
                {page.phone ? (
                  <a
                    href={`tel:${page.phone}`}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 font-semibold text-white transition hover:bg-slate-800"
                  >
                    <Phone size={18} />
                    <span dir="ltr">{page.phone}</span>
                  </a>
                ) : null}
                {mapsUrl ? (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl ring-1 ring-slate-200 font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <MapPin size={18} />
                    افتح على الخريطة
                  </a>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        <footer className="py-10 text-center text-[12px] text-slate-400">
          صفحة {page.name} · بتشتغل بـ{" "}
          <a href="https://dentkit.app" className="font-semibold text-slate-500 hover:text-slate-700">
            DentKit
          </a>
        </footer>
      </main>

      {/* ===== زرار ثابت تحت على الموبايل ===== */}
      {!framed && (showForm || page.whatsapp) ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/90 p-3 backdrop-blur @3xl:hidden">
          <div className="mx-auto flex max-w-lg gap-2">
            {showForm ? (
              <a
                href="#request"
                className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--lp-accent)] font-bold text-white shadow-lg transition hover:bg-[var(--lp-accent-hover)]"
              >
                ابعت طلب
                <ArrowLeft size={18} />
              </a>
            ) : null}
            {page.whatsapp ? (
              <a
                href={whatsAppLink(page.whatsapp, waText)}
                target="_blank"
                rel="noreferrer"
                aria-label="واتساب"
                className={clsx(
                  "inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#25d366] font-semibold text-white",
                  showForm ? "w-12" : "flex-1",
                )}
              >
                <MessageCircle size={20} />
                {showForm ? null : "كلّمنا على واتساب"}
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function InfoTile({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 bg-white p-4 @3xl:p-5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--lp-soft)] text-[var(--lp-accent)]">
        <Icon size={19} />
      </span>
      <div className="min-w-0">
        <p className="text-[12px] font-medium text-slate-500">{title}</p>
        <p className="mt-0.5 text-[14px] font-semibold leading-6 text-slate-800">{children}</p>
      </div>
    </div>
  );
}

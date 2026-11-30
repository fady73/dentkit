import { Hourglass, Info, MessageCircle, Phone, RotateCcw } from "lucide-react";
import clsx from "clsx";
import { LabLogo } from "@/components/lab-page/lab-page-view";
import { whatsAppLink } from "@/lib/domain/phone";
import { themeVars } from "@/lib/lab-page";
import type { RequestTrackLab } from "@/lib/request-tracking";

const COPY = {
  pending: {
    title: "طلبك اتسجل والمعمل هيأكده قريبًا",
    hint: "أول ما المعمل يأكده الصفحة دي هتتحوّل لوحدها لمتابعة الطلب، وهتلاقي رقم الطلب هناك.",
  },
  closed: {
    title: "الطلب ده مش متاح للمتابعة",
    hint: "كلّم المعمل لو محتاج تسأل عن الطلب.",
  },
} as const;

// رابط الطلب قبل ما ينزل أوردر (أو لو اتقفل من غير أوردر). من غير أي رقم: الرقم الوحيد هو رقم الطلب في متابعة الأوردر.
export function RequestTrackPending({ state, lab }: { state: "pending" | "closed"; lab: RequestTrackLab }) {
  const copy = COPY[state];
  const Icon = state === "pending" ? Hourglass : Info;
  const contactText = `السلام عليكم، بخصوص طلبي من صفحة ${lab.name}`;

  return (
    <div className="lp-root @container relative min-h-screen bg-[#f7f8fa] text-slate-900" style={themeVars(lab.theme) as React.CSSProperties}>
      <header className="relative isolate overflow-hidden bg-[linear-gradient(140deg,var(--lp-from)_0%,var(--lp-via)_55%,var(--lp-to)_120%)] text-white">
        <span className="pointer-events-none absolute -end-20 -top-20 size-64 rounded-full bg-white/10 blur-2xl" />
        <div className="relative mx-auto flex max-w-2xl items-center gap-3 px-5 pb-24 pt-6">
          <LabLogo page={{ name: lab.name, logoUrl: lab.logoUrl }} size="md" />
          <div className="min-w-0">
            <p className="text-[13px] text-white/75">متابعة طلبك عند</p>
            <p className="truncate text-[20px] font-bold leading-tight">{lab.name}</p>
          </div>
        </div>
      </header>

      <main className="relative mx-auto -mt-16 flex max-w-2xl flex-col gap-4 px-4 pb-10">
        <section className="lp-rise rounded-3xl bg-white p-5 shadow-[0_24px_60px_-28px_rgba(15,23,42,0.4)] ring-1 ring-slate-200/70">
          <div className="flex items-start gap-4">
            <span
              className={clsx(
                "relative flex size-14 shrink-0 items-center justify-center rounded-2xl shadow-lg",
                state === "pending" ? "bg-[var(--lp-accent)] text-white" : "bg-slate-500 text-white",
              )}
            >
              {state === "pending" ? <span className="absolute inset-0 animate-ping rounded-2xl bg-[var(--lp-ring)]" /> : null}
              <Icon size={28} className="relative" />
            </span>
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-slate-500">حالة الطلب</p>
              <h1 className="text-[22px] font-bold leading-tight text-slate-900">{copy.title}</h1>
              <p className="mt-1 text-[14px] leading-6 text-slate-600">{copy.hint}</p>
            </div>
          </div>
        </section>

        {state === "closed" && lab.slug ? (
          <a
            href={`/l/${lab.slug}#request`}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[var(--lp-accent)] font-bold text-white shadow-lg shadow-[var(--lp-ring)] transition hover:bg-[var(--lp-accent-hover)]"
          >
            <RotateCcw size={18} />
            ابعت طلب جديد
          </a>
        ) : null}

        {lab.whatsapp || lab.phone ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-5 ring-1 ring-slate-200/70">
            <div>
              <p className="font-bold text-slate-900">عندك سؤال؟</p>
              <p className="text-[13px] text-slate-500">كلّم {lab.name} مباشرة.</p>
            </div>
            <div className="flex gap-2">
              {lab.whatsapp ? (
                <a
                  href={whatsAppLink(lab.whatsapp, contactText)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#25d366] px-4 text-[14px] font-semibold text-white transition hover:brightness-95"
                >
                  <MessageCircle size={17} />
                  واتساب
                </a>
              ) : null}
              {lab.phone ? (
                <a
                  href={`tel:${lab.phone}`}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-slate-100 px-4 text-[14px] font-semibold text-slate-700 transition hover:bg-slate-200"
                >
                  <Phone size={17} />
                  اتصال
                </a>
              ) : null}
            </div>
          </section>
        ) : null}

        <footer className="pt-2 text-center text-[12px] leading-6 text-slate-400">
          {state === "pending" ? (
            <>
              الصفحة بتتحدّث لوحدها كل 20 ثانية.
              <br />
            </>
          ) : null}
          {lab.slug ? (
            <a href={`/l/${lab.slug}`} className="font-semibold text-slate-500 hover:text-slate-700">
              صفحة {lab.name}
            </a>
          ) : (
            lab.name
          )}{" "}
          · بتشتغل بـ{" "}
          <a href="https://dentkit.app" className="font-semibold text-slate-500 hover:text-slate-700">
            DentKit
          </a>
        </footer>
      </main>
    </div>
  );
}

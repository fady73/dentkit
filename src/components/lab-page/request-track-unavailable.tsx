import Link from "next/link";
import { Clock3, Home, Link2Off } from "lucide-react";
import { ToothIcon } from "@/components/brand";

const COPY = {
  not_found: {
    title: "لينك المتابعة ده مش شغّال",
    text: "اتأكد إنك فتحت اللينك كامل زي ما وصلك. لو لسه مش شغّال، كلّم المعمل اللي بعتله الطلب وهو يبعتلك اللينك تاني.",
  },
  rate_limited: {
    title: "محاولات كتير ورا بعض",
    text: "استنى شوية وافتح اللينك تاني.",
  },
  error: {
    title: "مش قادرين نعرض الطلب دلوقتي",
    text: "حصلت مشكلة مؤقتة. جرّب تفتح اللينك تاني بعد شوية.",
  },
} as const;

// اللينك غلط أو الطلب مش متاح: شاشة لطيفة بدل 404، ومن غير ما نقول إذا كان الطلب موجود ولا لأ.
export function RequestTrackUnavailable({ reason }: { reason: keyof typeof COPY }) {
  const copy = COPY[reason];
  const Badge = reason === "not_found" ? Link2Off : Clock3;
  return (
    <main className="lp-root relative flex min-h-screen items-center justify-center overflow-hidden bg-[linear-gradient(160deg,#f3faf9_0%,#eef2ff_60%,#ffffff_100%)] px-5 py-16">
      <span className="pointer-events-none absolute -top-24 end-[-6rem] size-80 rounded-full bg-[#3fb8af]/15 blur-3xl" />
      <span className="pointer-events-none absolute -bottom-28 start-[-5rem] size-80 rounded-full bg-[#6366f1]/10 blur-3xl" />

      <div className="lp-rise relative w-full max-w-md rounded-[28px] bg-white/85 p-8 text-center shadow-[0_30px_80px_-30px_rgba(15,23,42,0.35)] ring-1 ring-slate-200/70 backdrop-blur">
        <div className="relative mx-auto size-24">
          <span className="absolute inset-0 rounded-[26px] bg-[linear-gradient(140deg,#0f6e6b,#3fb8af)] shadow-lg" />
          <span className="absolute inset-0 flex items-center justify-center text-white">
            <ToothIcon size={46} />
          </span>
          <span className="absolute -bottom-2 -end-2 flex size-10 items-center justify-center rounded-full bg-white text-[#0f6e6b] shadow-md ring-4 ring-white">
            <Badge size={20} />
          </span>
        </div>

        <h1 className="mt-7 text-[24px] font-bold text-slate-900">{copy.title}</h1>
        <p className="mt-3 text-[15px] leading-7 text-slate-600">{copy.text}</p>

        <div className="mt-7 flex flex-col gap-2.5">
          <Link
            href="/"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#0f6e6b] font-semibold text-white transition hover:bg-[#0b5553]"
          >
            <Home size={18} />
            الصفحة الرئيسية
          </Link>
        </div>
        <p className="mt-6 text-[12px] text-slate-400">متابعة الطلبات على DentKit</p>
      </div>
    </main>
  );
}

"use client";

import { useState } from "react";
import { ArrowLeft, Check, CheckCircle2, Copy, Hourglass, MessageCircle, Radar, RotateCcw } from "lucide-react";
import { TrackLinkActions } from "@/components/lab-page/track-link-actions";
import { whatsAppLink } from "@/lib/domain/phone";
import type { PublicLabPage } from "@/lib/lab-page";
import { ORDER_NUMBER_LABEL, labContactText, orderNumberText, trackShareText } from "@/lib/request-tracking";

/**
 * orderNumber = رقم الطلب لو نزل أوردر وقت الإرسال (الرقم الوحيد اللي بيظهر).
 * pending = لسه ما نزلش أوردر (المعمل هيأكده): مفيش رقم، ولينك المتابعة بيحوّل للأوردر لما يتأكد.
 */
export type RequestDone = {
  orderNumber: number | null;
  pending: boolean;
  warning: string | null;
  /** عدد الملفات اللي لسه بتترفع في الخلفية بعد ما الطلب اتسجل (0 = خلصت أو مفيش) */
  uploading?: number;
  trackUrl: string | null;
  trackPath: string | null;
};

// شاشة "طلبك وصل" بعد الإرسال: رقم الطلب ولينك متابعته، والتواصل
export function RequestSuccess({
  page,
  done,
  doctorName,
  doctorPhone,
  onAgain,
}: {
  page: Pick<PublicLabPage, "name" | "thankYou" | "whatsapp">;
  done: RequestDone;
  doctorName: string;
  doctorPhone: string;
  onAgain: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const code = done.pending ? null : orderNumberText(done.orderNumber);
  const waText = labContactText({ doctorName, labName: page.name, orderNumber: code ? done.orderNumber : null });

  return (
    <div className="lp-pop flex flex-col items-center py-6 text-center">
      <span className="relative flex size-20 items-center justify-center">
        <span className="absolute inset-0 animate-ping rounded-full bg-[var(--lp-ring)]" />
        <span className="relative flex size-20 items-center justify-center rounded-full bg-[var(--lp-accent)] text-white shadow-xl">
          <CheckCircle2 size={40} />
        </span>
      </span>
      <h3 className="mt-6 text-[24px] font-bold text-slate-900">طلبك وصل!</h3>
      <p className="mt-2 max-w-md whitespace-pre-line text-[15px] leading-7 text-slate-600">
        {done.pending
          ? `شكرًا يا دكتور. ${page.name} هيراجع الطلب، ولو فيه تفصيلة ناقصة المعمل هيكلّمك.`
          : (page.thankYou ?? `شكرًا يا دكتور. طلبك نزل في شغل ${page.name} على طول، ولو فيه تفصيلة ناقصة المعمل هيكلّمك.`)}
      </p>
      {code ? (
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            } catch {
              // مش مهم
            }
          }}
          className="mt-5 inline-flex items-center gap-3 rounded-2xl border border-dashed border-[var(--lp-border)] bg-[var(--lp-soft)] px-5 py-3"
        >
          <span className="text-[13px] text-slate-600">{ORDER_NUMBER_LABEL}</span>
          <span dir="ltr" className="text-[22px] font-bold tracking-wide text-[var(--lp-accent)]">
            {code}
          </span>
          <span className="text-slate-500">{copied ? <Check size={18} /> : <Copy size={18} />}</span>
        </button>
      ) : null}
      {done.pending ? (
        <p className="mt-5 inline-flex max-w-md items-center gap-2 rounded-2xl bg-[var(--lp-soft)] px-4 py-3 text-[14px] font-medium text-[var(--lp-accent)]">
          <Hourglass size={17} className="shrink-0" />
          طلبك اتسجل والمعمل هيأكده قريبًا
        </p>
      ) : null}
      {done.trackUrl && done.trackPath ? (
        <div className="mt-6 w-full max-w-sm rounded-3xl bg-white p-4 text-start shadow-[0_20px_50px_-24px_rgba(15,23,42,0.35)] ring-1 ring-[var(--lp-border)]">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--lp-soft)] text-[var(--lp-accent)]">
              <Radar size={22} />
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-bold text-slate-900">تابع طلبك لحظة بلحظة</p>
              <p className="text-[12px] leading-5 text-slate-500">
                {done.pending ? "أول ما المعمل يأكده هتشوف رقم الطلب ومراحل الشغل من نفس اللينك." : "هتشوف الشغل وصل لأنهي مرحلة لحد التسليم."}
              </p>
            </div>
          </div>
          <a
            href={done.trackPath}
            className="mt-4 inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--lp-accent)] text-[16px] font-bold text-white shadow-lg shadow-[var(--lp-ring)] transition hover:bg-[var(--lp-accent-hover)] active:scale-[0.99]"
          >
            تابع طلبك
            <ArrowLeft size={19} />
          </a>
          <div className="mt-3">
            <TrackLinkActions
              url={done.trackUrl}
              shareText={trackShareText({ labName: page.name, orderNumber: code ? done.orderNumber : null, url: done.trackUrl })}
              selfPhone={doctorPhone}
            />
          </div>
          <p className="mt-3 text-center text-[12px] leading-5 text-slate-500">احفظ اللينك ده. ومحفوظ كمان على الجهاز ده في «طلباتي» فوق الفورم.</p>
        </div>
      ) : null}
      {done.uploading ? (
        <p className="mt-4 flex max-w-md items-center gap-2 rounded-xl bg-sky-50 px-4 py-3 text-[14px] text-sky-800 ring-1 ring-sky-200">
          <Hourglass size={16} className="shrink-0 animate-pulse" />
          الطلب وصل. بنرفع {done.uploading === 1 ? "الملف" : `${done.uploading} ملفات`} دلوقتي، خلّي الصفحة مفتوحة ثواني.
        </p>
      ) : null}
      {done.warning ? (
        <p className="mt-4 max-w-md rounded-xl bg-amber-50 px-4 py-3 text-[14px] text-amber-800 ring-1 ring-amber-200">{done.warning}</p>
      ) : null}
      <div className="mt-6 flex w-full max-w-sm flex-col gap-2.5">
        {page.whatsapp ? (
          <a
            href={whatsAppLink(page.whatsapp, waText)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#25d366] font-semibold text-white transition hover:brightness-95"
          >
            <MessageCircle size={18} />
            تابع مع المعمل على واتساب
          </a>
        ) : null}
        <button
          type="button"
          onClick={onAgain}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl font-semibold text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-50"
        >
          <RotateCcw size={17} />
          ابعت طلب تاني
        </button>
      </div>
    </div>
  );
}

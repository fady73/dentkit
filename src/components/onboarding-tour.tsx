"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import clsx from "clsx";
import { buttonClass } from "@/components/ui";
import { NEW_LAB_MARKER, TOUR_DONE_KEY, TOUR_QUERY, TOUR_STEPS, tourTarget, type TourStep } from "@/lib/onboarding";

type Rect = { top: number; left: number; width: number; height: number };

const PAD = 6;
const CARD_WIDTH = 320;

// السايدبار بيترسم مرتين (ديسكتوب + درج الموبايل)، فناخد النسخة الظاهرة بس
function visibleTarget(id: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(tourTarget(id))) {
    const box = el.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) return el;
  }
  return null;
}

function readDone(): boolean {
  try {
    return localStorage.getItem(TOUR_DONE_KEY) === "1";
  } catch {
    return false;
  }
}

function markDone() {
  try {
    localStorage.setItem(TOUR_DONE_KEY, "1");
  } catch {
    // المتصفح ممكن يمنع التخزين، الجولة هتظهر تاني المرة الجاية بس
  }
}

// جولة إرشادية بتشاور على أجزاء البرنامج واحدة واحدة.
// بتبدأ لوحدها أول مرة لمعمل جديد، أو لما الرابط يبقى فيه ?tour=1
export function OnboardingTour() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [index, setIndex] = useState<number | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [steps, setSteps] = useState<readonly TourStep[]>(TOUR_STEPS);

  // الخطوات اللي عنصرها مش موجود خالص (زي الحسابات للفني) بتتشال
  const start = useCallback(() => {
    setSteps(TOUR_STEPS.filter((s) => !s.target || document.querySelector(tourTarget(s.target))));
    setIndex((current) => current ?? 0);
  }, []);

  // تشغيل الجولة
  useEffect(() => {
    const forced = params.get(TOUR_QUERY) === "1";
    if (forced) {
      start();
      // نشيل ?tour=1 من الرابط عشان الريفرش ميعيدهاش
      const next = new URLSearchParams(params);
      next.delete(TOUR_QUERY);
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
      return;
    }
    if (!readDone() && document.querySelector(`[${NEW_LAB_MARKER}]`)) start();
  }, [params, pathname, router, start]);

  const step = index === null ? null : steps[index];

  const measure = useCallback(() => {
    if (!step?.target) return setRect(null);
    const el = visibleTarget(step.target);
    if (!el) return setRect(null);
    el.scrollIntoView({ block: "nearest" });
    const box = el.getBoundingClientRect();
    setRect({ top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 });
  }, [step]);

  useLayoutEffect(() => {
    if (!step) return;
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step, measure]);

  const close = useCallback(() => {
    markDone();
    setIndex(null);
  }, []);

  useEffect(() => {
    if (index === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, close]);

  if (index === null || !step) return null;

  const last = index === steps.length - 1;
  // معمل جديد: آخر زرار بيرجّعه لكارت "جهّز معملك" (لو مش عليه). لو بيعيد الجولة: بيقفلها بس
  const newLab = Boolean(document.querySelector(`[${NEW_LAB_MARKER}]`));
  const finish = () => {
    close();
    if (newLab && pathname !== "/today") router.push("/today");
  };

  // مكان الكارت: جنب العنصر لو فيه مساحة، تحته لو مفيش، أو في النص لو مفيش عنصر
  let cardStyle: React.CSSProperties;
  if (rect) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const spaceLeft = rect.left;
    const spaceRight = vw - (rect.left + rect.width);
    const top = Math.min(Math.max(12, rect.top), vh - 260);
    if (spaceLeft >= CARD_WIDTH + 16) {
      cardStyle = { top, left: rect.left - CARD_WIDTH - 12 };
    } else if (spaceRight >= CARD_WIDTH + 16) {
      cardStyle = { top, left: rect.left + rect.width + 12 };
    } else {
      cardStyle = {
        top: Math.min(rect.top + rect.height + 12, vh - 260),
        left: Math.min(Math.max(12, rect.left), vw - CARD_WIDTH - 12),
      };
    }
  } else {
    cardStyle = { top: "50%", left: "50%", transform: "translate(-50%, -50%)" };
  }

  return (
    <div className="no-print fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {rect ? (
        // الضلمة حوالين العنصر بس، والعنصر نفسه منوّر
        <div
          className="pointer-events-none fixed rounded-xl ring-2 ring-accent transition-all duration-200"
          style={{ ...rect, boxShadow: "0 0 0 9999px rgba(8, 24, 24, 0.55)" }}
        />
      ) : (
        <div className="fixed inset-0 bg-[rgba(8,24,24,0.55)]" />
      )}

      <div
        className="fixed w-[320px] max-w-[calc(100vw-24px)] rounded-xl border border-line bg-h-ffffff p-5 shadow-xl"
        style={cardStyle}
      >
        <button
          type="button"
          onClick={close}
          aria-label="قفل الجولة"
          className="absolute end-3 top-3 flex size-8 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-ink"
        >
          <X size={18} />
        </button>
        <p className="text-[12px] font-medium text-muted">
          {index + 1} من {steps.length}
        </p>
        <h2 id="tour-title" className="mt-1 pe-8 text-base font-semibold text-ink">
          {step.title}
        </h2>
        <p className="mt-2 text-sm leading-6 text-h-3e4948">{step.body}</p>

        <div className="mt-4 flex items-center gap-1">
          {steps.map((_, dot) => (
            <span
              key={dot}
              className={clsx("h-1.5 rounded-full transition-all", dot === index ? "w-5 bg-brand" : "w-1.5 bg-line")}
            />
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          {index === 0 ? (
            <button type="button" onClick={close} className="text-[13px] font-medium text-muted hover:text-brand">
              مش دلوقتي
            </button>
          ) : (
            <button type="button" onClick={() => setIndex(index - 1)} className={buttonClass("ghost", "sm")}>
              السابق
            </button>
          )}
          {last ? (
            <button type="button" onClick={finish} className={buttonClass("primary", "sm")}>
              {newLab ? "يلا نبدأ" : "تمام"}
            </button>
          ) : (
            <button type="button" onClick={() => setIndex(index + 1)} className={buttonClass("primary", "sm")} autoFocus>
              {index === 0 ? "يلا نبدأ" : "التالي"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import {
  CHART_SIZE,
  LOWER_ORDER,
  UPPER_ORDER,
  bridgePontics,
  chartLayout,
  fdiToUniversal,
  normalizeTeeth,
  toothHitRadii,
  type ToothGeometry,
} from "@/lib/domain/teeth";

const BRAND = "#0F6E6B";
const BRIDGE_FILL = "#CFE8E6";

type Numbering = "fdi" | "universal" | "both";
const NUMBERING_KEY = "maal-teeth-numbering";
const NUMBERING_OPTIONS: { key: Numbering; label: string }[] = [
  { key: "fdi", label: "FDI" },
  { key: "universal", label: "Universal" },
  { key: "both", label: "الاثنين" },
];

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

function clampZoom(value: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

/** حالة التكبير: s المقياس، و x/y إزاحة المجسم جوه المربع بالبكسل */
type View = { s: number; x: number; y: number };
const RESET_VIEW: View = { s: 1, x: 0, y: 0 };

/** يمنع المجسم إنه يتسحب بره المربع */
function clampView(v: View, w: number, h: number): View {
  const s = clampZoom(v.s);
  return {
    s,
    x: Math.min(0, Math.max(w - w * s, v.x)),
    y: Math.min(0, Math.max(h - h * s, v.y)),
  };
}

/** تكبير حوالين نقطة (px, py) جوه المربع بحيث النقطة دي تفضل مكانها */
function zoomAround(v: View, nextScale: number, px: number, py: number): View {
  const s = clampZoom(nextScale);
  const k = s / v.s;
  return { s, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
}

function ToothShape({
  tooth,
  fill,
  stroke,
  dashed,
  grooveColor,
}: {
  tooth: ToothGeometry;
  fill: string;
  stroke: string;
  dashed: boolean;
  grooveColor: string;
}) {
  const { width: w, height: h, type } = tooth;
  const common = {
    fill,
    stroke,
    strokeWidth: stroke === BRAND ? 2.5 : 1.5,
    strokeDasharray: dashed ? "4 3" : undefined,
  };

  if (type === "incisor") {
    return <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={w * 0.38} {...common} />;
  }

  if (type === "canine") {
    // نقطة الماء: الطرف المدبب ناحية برا القوس (الاتجاه -y)
    const d = [
      `M 0 ${-h / 2}`,
      `C ${w * 0.6} ${-h * 0.1}, ${w * 0.52} ${h / 2}, 0 ${h / 2}`,
      `C ${-w * 0.52} ${h / 2}, ${-w * 0.6} ${-h * 0.1}, 0 ${-h / 2} Z`,
    ].join(" ");
    return <path d={d} {...common} />;
  }

  if (type === "premolar") {
    return (
      <>
        <ellipse cx={0} cy={0} rx={w / 2} ry={h / 2} {...common} />
        <line x1={-w / 2 + 6} y1={0} x2={w / 2 - 6} y2={0} stroke={grooveColor} strokeWidth={1.2} strokeLinecap="round" />
      </>
    );
  }

  // ضرس: مربع مدوّر بأربع قمم
  return (
    <>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={11} {...common} />
      <path
        d={`M ${-w / 2 + 7} 0 H ${w / 2 - 7} M 0 ${-h / 2 + 6} V ${h / 2 - 6}`}
        stroke={grooveColor}
        strokeWidth={1.2}
        strokeLinecap="round"
        fill="none"
      />
    </>
  );
}

function transformOf(tooth: ToothGeometry) {
  const base = `translate(${tooth.x} ${tooth.y}) rotate(${tooth.angle})`;
  return tooth.jaw === "lower" ? `${base} scale(1 -1)` : base;
}

type Props = {
  /** القيمة الابتدائية لو المجسم بيدير حالته بنفسه */
  initial?: readonly string[];
  /** لو اتبعتت، المجسم بيبقى controlled والأب هو اللي بيرسل الحقول المخفية */
  value?: readonly string[];
  editable?: boolean;
  /** اسم الحقل المخفي اللي بيتبعت مع الفورم (في الوضع غير الـ controlled) */
  name?: string;
  onChange?: (teeth: string[]) => void;
  /** لون تعبئة الأسنان المختارة (مثلاً لون الدرجة)؛ الافتراضي لون الـ brand */
  selectedFill?: string;
};

export function ToothChart({ initial = [], value, editable = false, name = "teeth", onChange, selectedFill }: Props) {
  const gradientId = useId();
  const [internal, setInternal] = useState<string[]>(() => normalizeTeeth(initial));
  const [hover, setHover] = useState<string | null>(null);
  const [numbering, setNumbering] = useState<Numbering>("both");
  const [view, setView] = useState<View>(RESET_VIEW);
  const [fitWidth, setFitWidth] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<View>(RESET_VIEW);
  const sizeRef = useRef({ w: 0, h: 0 });
  const ignoreClick = useRef(false);
  const layout = useMemo(() => chartLayout(), []);

  // بيتنده من الـ listeners، فبيعتمد على refs بس عشان يفضل دايماً بآخر قيمة
  const commitView = useCallback((next: View) => {
    const { w, h } = sizeRef.current;
    const clamped = w > 0 ? clampView(next, w, h) : RESET_VIEW;
    viewRef.current = clamped;
    setView(clamped);
  }, []);

  function zoomBy(delta: number) {
    const { w, h } = sizeRef.current;
    commitView(zoomAround(viewRef.current, viewRef.current.s + delta, w / 2, h / 2));
  }

  // مقاس المربع؛ لو اتغير (لف الموبايل مثلاً) بنحافظ على نفس الجزء المتكبر
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const prev = sizeRef.current;
      sizeRef.current = { w, h };
      setFitWidth(w);
      if (prev.w && prev.w !== w) {
        const r = w / prev.w;
        const v = viewRef.current;
        commitView({ s: v.s, x: v.x * r, y: v.y * r });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [commitView]);

  // تكبير بصباعين، سحب بصباع واحد وهو متكبر، سحب بالماوس، و Ctrl + عجلة الماوس / pinch التاتش باد
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    type Point = { x: number; y: number };
    type Gesture =
      | { kind: "pinch"; dist: number; mid: Point; view: View }
      | { kind: "pan"; from: Point; view: View }
      | null;
    let gesture: Gesture = null;
    let moved = false;
    let drag: { id: number; from: Point; view: View } | null = null;

    const local = (p: { clientX: number; clientY: number }): Point => {
      const rect = el.getBoundingClientRect();
      return { x: p.clientX - rect.left, y: p.clientY - rect.top };
    };
    const finish = () => {
      if (moved) {
        // الصباع اللي كان بيسحب ميختارش سنة لما يترفع
        ignoreClick.current = true;
        window.setTimeout(() => {
          ignoreClick.current = false;
        }, 350);
      }
      moved = false;
    };
    const begin = (touches: TouchList) => {
      if (touches.length >= 2) {
        const a = local(touches[0]);
        const b = local(touches[1]);
        gesture = {
          kind: "pinch",
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          view: viewRef.current,
        };
      } else if (touches.length === 1 && viewRef.current.s > 1) {
        gesture = { kind: "pan", from: local(touches[0]), view: viewRef.current };
      } else {
        gesture = null;
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      // صباعين جوه المربع = تكبير المجسم مش الصفحة
      if (event.touches.length >= 2) event.preventDefault();
      begin(event.touches);
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!gesture) return;
      if (gesture.kind === "pinch" && event.touches.length >= 2) {
        event.preventDefault();
        if (gesture.dist <= 0) return;
        const a = local(event.touches[0]);
        const b = local(event.touches[1]);
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const zoomed = zoomAround(gesture.view, (gesture.view.s * dist) / gesture.dist, gesture.mid.x, gesture.mid.y);
        commitView({ s: zoomed.s, x: zoomed.x + mid.x - gesture.mid.x, y: zoomed.y + mid.y - gesture.mid.y });
        moved = true;
      } else if (gesture.kind === "pan" && event.touches.length === 1) {
        const p = local(event.touches[0]);
        const dx = p.x - gesture.from.x;
        const dy = p.y - gesture.from.y;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        event.preventDefault();
        moved = true;
        commitView({ s: gesture.view.s, x: gesture.view.x + dx, y: gesture.view.y + dy });
      }
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length === 0) {
        gesture = null;
        finish();
      } else {
        // شال صباع من الاتنين: نكمّل سحب بالصباع الباقي
        begin(event.touches);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.button !== 0 || viewRef.current.s <= 1) return;
      drag = { id: event.pointerId, from: local(event), view: viewRef.current };
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const p = local(event);
      const dx = p.x - drag.from.x;
      const dy = p.y - drag.from.y;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      commitView({ s: drag.view.s, x: drag.view.x + dx, y: drag.view.y + dy });
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null;
      finish();
    };

    const onWheel = (event: WheelEvent) => {
      // العجلة لوحدها بتسكرول الصفحة عادي؛ Ctrl + عجلة أو pinch التاتش باد بيكبّر
      if (!event.ctrlKey) return;
      event.preventDefault();
      const p = local(event);
      const v = viewRef.current;
      commitView(zoomAround(v, v.s * Math.exp(-event.deltaY * 0.01), p.x, p.y));
    };
    // Safari بيبعت gesture events للـ pinch؛ نمنعها عشان الصفحة كلها متتكبرش
    const onGesture = (event: Event) => event.preventDefault();

    el.addEventListener("touchstart", onTouchStart, { passive: false });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd);
    el.addEventListener("touchcancel", onTouchEnd);
    el.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGesture);
    el.addEventListener("gesturechange", onGesture);
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      el.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGesture);
      el.removeEventListener("gesturechange", onGesture);
    };
  }, [commitView]);

  // نفتكر اختيار المستخدم لنظام الترقيم على نفس الجهاز
  useEffect(() => {
    try {
      const saved = localStorage.getItem(NUMBERING_KEY);
      if (saved === "fdi" || saved === "universal" || saved === "both") setNumbering(saved);
    } catch {
      // ignore
    }
  }, []);

  function chooseNumbering(next: Numbering) {
    setNumbering(next);
    try {
      localStorage.setItem(NUMBERING_KEY, next);
    } catch {
      // ignore
    }
  }
  const controlled = value !== undefined;

  const selected = useMemo(() => (controlled ? normalizeTeeth(value) : internal), [controlled, value, internal]);
  const pontics = useMemo(() => bridgePontics(selected), [selected]);
  const selectedSet = new Set(selected);
  const ponticSet = new Set(pontics);

  function update(next: string[]) {
    const normalized = normalizeTeeth(next);
    if (!controlled) setInternal(normalized);
    onChange?.(normalized);
  }

  function toggle(fdi: string) {
    if (!editable) return;
    if (ignoreClick.current) return;
    update(selectedSet.has(fdi) ? selected.filter((t) => t !== fdi) : [...selected, fdi]);
  }

  // كل سنة ليها handler بتاعها على عنصرها هي بس (مفيش حساب "أقرب سنة" من مكان الضغطة).
  // نفس الضغطة ما تتنفذش مرتين لو وصلت لأكتر من عنصر (مثلًا الدايرة والرقم).
  const lastTap = useRef<Event | null>(null);
  function tap(fdi: string) {
    return (event: React.MouseEvent) => {
      event.stopPropagation();
      if (lastTap.current === event.nativeEvent) return;
      lastTap.current = event.nativeEvent;
      toggle(fdi);
    };
  }
  function hoverProps(fdi: string) {
    return editable
      ? {
          onPointerEnter: (event: React.PointerEvent) => {
            if (event.pointerType === "mouse") setHover(fdi);
          },
          onPointerLeave: () => setHover((current) => (current === fdi ? null : current)),
        }
      : {};
  }

  // على الموبايل مساحة الضغط أكبر، بس عمرها ما تدخل في مساحة سنة جنبها (domain/teeth: toothHitRadii)
  const compact = fitWidth > 0 && fitWidth < 768;
  const hitRadii = useMemo(() => toothHitRadii(layout, compact ? 18 : 8), [layout, compact]);

  const byFdi = new Map(layout.map((tooth) => [tooth.fdi, tooth]));

  // خط رفيع بيربط طرفي الكوبري والجسر
  const connectors = pontics
    .map((fdi) => {
      const order = (UPPER_ORDER as readonly string[]).includes(fdi) ? UPPER_ORDER : LOWER_ORDER;
      const index = (order as readonly string[]).indexOf(fdi);
      const a = byFdi.get(order[index - 1]);
      const b = byFdi.get(order[index + 1]);
      const middle = byFdi.get(fdi);
      return a && b && middle ? { fdi, a, b, middle } : null;
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  return (
    <div className="min-w-0 max-w-full">
      {editable && !controlled
        ? selected.map((tooth) => <input key={tooth} type="hidden" name={name} value={tooth} />)
        : null}

      <div className={editable ? "" : "rounded-xl border border-line bg-h-ffffff p-4"}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className="text-muted">
            {numbering === "both"
              ? "الرقم الكبير FDI والصغير Universal"
              : numbering === "fdi"
                ? "ترقيم FDI الدولي"
                : "ترقيم Universal الأمريكي (1–32)"}
          </span>
          <div className="inline-flex rounded-lg bg-h-f2f4f7 p-0.5" role="radiogroup" aria-label="نظام ترقيم الأسنان">
            {NUMBERING_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                role="radio"
                aria-checked={numbering === option.key}
                onClick={() => chooseNumbering(option.key)}
                className={
                  numbering === option.key
                    ? "rounded-md bg-h-ffffff px-2.5 py-1 font-semibold text-brand shadow-sm"
                    : "rounded-md px-2.5 py-1 text-muted hover:text-ink"
                }
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="relative mx-auto flex w-full min-w-0 max-w-[640px] flex-col items-center overflow-hidden rounded-xl bg-gradient-to-b from-h-f9fbfb to-h-f1f5f5 p-3 shadow-inner sm:p-4">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(#bec9c7_1px,transparent_1px)] [background-size:16px_16px] opacity-25" />

          {/* الاتجاهات: يمين المريض على شمال الشاشة */}
          <div className="relative z-10 grid w-full min-w-0 grid-cols-2 items-center gap-1.5 px-0 text-[10px] font-semibold text-h-6e7978 sm:flex sm:flex-wrap sm:justify-between sm:gap-2 sm:px-2 sm:text-[11px]" dir="ltr">
            <span className="flex min-w-0 items-center gap-1 rounded bg-h-f9f9ff/80 px-2 py-1 shadow-sm sm:px-2.5">
              <span className="size-1.5 rounded-full bg-h-6e7978" />
              يمين المريض (Right)
            </span>
            <span className="order-first col-span-2 justify-self-center rounded-full bg-h-e0e8ff px-3 py-1 text-[13px] font-bold text-h-005452 shadow-sm sm:order-none sm:col-auto sm:text-sm" dir="rtl">
              الفك العلوي (Maxilla)
            </span>
            <span className="flex min-w-0 items-center justify-end gap-1 rounded bg-h-f9f9ff/80 px-2 py-1 text-right shadow-sm sm:px-2.5">
              يسار المريض (Left)
              <span className="size-1.5 rounded-full bg-h-6e7978" />
            </span>
          </div>

          {/* contain: عرض الإطار ميتأثرش بعرض المجسم، وإلا بيكبر في لوب مع الـ ResizeObserver */}
          <div className="relative z-10 mt-2 w-full min-w-0 max-w-full [contain:inline-size]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="min-w-0 text-[12px] leading-snug text-muted">
                كبّر بصباعين أو بالأزرار، واسحب عشان تتحرك
              </span>
              <div className="inline-flex shrink-0 items-center rounded-lg bg-h-ffffff p-0.5 shadow-sm">
                <button
                  type="button"
                  aria-label="تصغير"
                  disabled={view.s <= MIN_ZOOM}
                  onClick={() => zoomBy(-0.5)}
                  className="flex size-10 items-center justify-center rounded-md text-ink disabled:opacity-40"
                >
                  <ZoomOut size={18} />
                </button>
                <button
                  type="button"
                  aria-label="تكبير"
                  disabled={view.s >= MAX_ZOOM}
                  onClick={() => zoomBy(0.5)}
                  className="flex size-10 items-center justify-center rounded-md text-ink disabled:opacity-40"
                >
                  <ZoomIn size={18} />
                </button>
                <button
                  type="button"
                  aria-label="رجّع المجسم كله"
                  disabled={view.s <= MIN_ZOOM}
                  onClick={() => commitView(RESET_VIEW)}
                  className="flex h-10 items-center gap-1 rounded-md px-2 text-[12px] font-semibold text-brand disabled:text-muted disabled:opacity-60"
                >
                  <Maximize2 size={14} />
                  {Math.round(view.s * 100)}%
                </button>
              </div>
            </div>
            {/* المربع ثابت بنسبة المجسم؛ المجسم جواه بيتكبر ويتسحب من غير ما الصفحة تتأثر */}
            <div
              ref={viewportRef}
              dir="ltr"
              className="relative w-full overflow-hidden overscroll-contain rounded-lg border border-white/70 bg-white/35"
              style={{
                aspectRatio: `${CHART_SIZE.width} / ${CHART_SIZE.height}`,
                // مش متكبر: الصباع الواحد يسكرول الصفحة عادي. متكبر: يسحب المجسم
                touchAction: view.s > 1 ? "none" : "pan-y",
                cursor: view.s > 1 ? "grab" : undefined,
              }}
            >
          <svg
            viewBox={`0 0 ${CHART_SIZE.width} ${CHART_SIZE.height}`}
            style={
              fitWidth > 0
                ? {
                    position: "absolute",
                    left: 0,
                    top: 0,
                    // مقاس حقيقي بدل CSS scale عشان الرسم يفضل حاد وهو متكبر
                    width: fitWidth * view.s,
                    height: ((fitWidth * CHART_SIZE.height) / CHART_SIZE.width) * view.s,
                    transform: `translate(${view.x}px, ${view.y}px)`,
                    maxWidth: "none",
                    direction: "ltr",
                  }
                : { width: "100%", height: "auto", direction: "ltr" }
            }
            role="group"
            aria-label="مجسم الأسنان"
            className="block max-w-none select-none overflow-hidden"
          >
            <defs>
              <radialGradient id={gradientId} cx="50%" cy="40%" r="70%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="60%" stopColor="#FBF8F2" />
                <stop offset="100%" stopColor="#EDE5D3" />
              </radialGradient>
            </defs>

            {/* المحور الإطباقي */}
            <line
              x1={150}
              x2={CHART_SIZE.width - 150}
              y1={CHART_SIZE.height / 2}
              y2={CHART_SIZE.height / 2}
              stroke="#bec9c7"
              strokeOpacity={0.6}
              strokeDasharray="4 4"
            />
            <rect
              x={CHART_SIZE.width / 2 - 100}
              y={CHART_SIZE.height / 2 - 9}
              width={200}
              height={18}
              rx={9}
              fill="#F4F7F7"
            />
            <text
              x={CHART_SIZE.width / 2}
              y={CHART_SIZE.height / 2}
              fontSize={10}
              fontWeight={700}
              letterSpacing={1}
              fill="#6e7978"
              textAnchor="middle"
              dominantBaseline="middle"
            >
              OCCLUSAL PLANE
            </text>

            {connectors.map(({ fdi, a, b, middle }) => (
              <path
                key={`bridge-${fdi}`}
                d={`M ${a.x} ${a.y} L ${middle.x} ${middle.y} L ${b.x} ${b.y}`}
                stroke={BRAND}
                strokeWidth={3}
                strokeOpacity={0.55}
                strokeLinecap="round"
                fill="none"
              />
            ))}

            {/* طبقة الضغط: دايرة شفافة حوالين كل سنة، تحت الرسمة. الدواير مش متداخلة */}
            {editable
              ? layout.map((tooth) => (
                  <circle
                    key={`hit-${tooth.fdi}`}
                    cx={tooth.x}
                    cy={tooth.y}
                    r={hitRadii.get(tooth.fdi)}
                    fill="transparent"
                    aria-hidden="true"
                    data-tooth={tooth.fdi}
                    style={{ cursor: "pointer" }}
                    onClick={tap(tooth.fdi)}
                    {...hoverProps(tooth.fdi)}
                  />
                ))
              : null}

            {layout.map((tooth) => {
              const isSelected = selectedSet.has(tooth.fdi);
              const isPontic = ponticSet.has(tooth.fdi);
              const isHover = editable && hover === tooth.fdi;

              const fill = isSelected ? (selectedFill ?? BRAND) : isPontic ? BRIDGE_FILL : `url(#${gradientId})`;
              const stroke = isSelected || isPontic || isHover ? BRAND : "#D8D0C0";
              const grooveColor = isSelected ? (selectedFill ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.4)") : "#D8D0C0";

              return (
                <g
                  key={tooth.fdi}
                  transform={transformOf(tooth)}
                  data-tooth={tooth.fdi}
                  onClick={editable ? tap(tooth.fdi) : undefined}
                  {...hoverProps(tooth.fdi)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      toggle(tooth.fdi);
                    }
                  }}
                  role={editable ? "button" : undefined}
                  tabIndex={editable ? 0 : undefined}
                  aria-pressed={editable ? isSelected : undefined}
                  aria-label={`سنة ${tooth.fdi}${isPontic ? " جسر" : ""}`}
                  style={{ cursor: editable ? "pointer" : "default", outline: "none" }}
                >
                  <ToothShape
                    tooth={tooth}
                    fill={fill}
                    stroke={stroke}
                    dashed={isPontic && !isSelected}
                    grooveColor={grooveColor}
                  />
                </g>
              );
            })}

            {layout.map((tooth) => {
              const isSelected = selectedSet.has(tooth.fdi);
              const universal = fdiToUniversal(tooth.fdi);
              const main = numbering === "universal" ? String(universal) : tooth.fdi;

              // الرقم التاني بيتحط ناحية برا القوس عشان ميزاحمش السنان
              const dx = tooth.labelX - tooth.x;
              const dy = tooth.labelY - tooth.y;
              const length = Math.hypot(dx, dy) || 1;
              const secondX = tooth.labelX + (dx / length) * 12;
              const secondY = tooth.labelY + (dy / length) * 12;

              return (
                <g
                  key={`label-${tooth.fdi}`}
                  aria-hidden="true"
                  onClick={editable ? tap(tooth.fdi) : undefined}
                  style={editable ? { cursor: "pointer" } : undefined}
                >
                  <text
                    x={tooth.labelX}
                    y={tooth.labelY}
                    fontSize={11}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={isSelected ? BRAND : "#667085"}
                    fontWeight={isSelected ? 700 : 500}
                  >
                    {main}
                  </text>
                  {numbering === "both" ? (
                    <text
                      x={secondX}
                      y={secondY}
                      fontSize={9}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={isSelected ? BRAND : "#98a2b3"}
                      fontWeight={isSelected ? 700 : 400}
                    >
                      {universal}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
            </div>
          </div>

          <span className="relative z-10 mt-2 rounded-full bg-h-e0e8ff px-3 py-0.5 text-sm font-bold text-h-446463 shadow-sm">
            الفك السفلي (Mandible)
          </span>
        </div>

        {editable ? null : (
          <div className="mt-3 border-t border-line pt-3">
            <p className="text-sm">
              <span className="text-muted">المختارة: </span>
              <span className="font-medium">
                {selected.length ? [...selected].sort((a, b) => Number(a) - Number(b)).join("، ") : "لا شيء"}
              </span>
            </p>

            <div className="mt-2 flex items-center gap-5 text-[13px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="inline-block size-3 rounded-sm" style={{ background: BRAND }} /> مختارة
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block size-3 rounded-sm border border-dashed"
                  style={{ background: BRIDGE_FILL, borderColor: BRAND }}
                />
                جسر
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block size-3 rounded-sm border"
                  style={{ background: "#FBF8F2", borderColor: "#D8D0C0" }}
                />
                عادية
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

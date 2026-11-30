"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import {
  CHART_SIZE,
  LOWER_ORDER,
  UPPER_ORDER,
  bridgePontics,
  chartLayout,
  fdiToUniversal,
  normalizeTeeth,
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
const MAX_ZOOM = 3;

function clampZoom(value: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));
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
  const [zoom, setZoom] = useState(1);
  const [fitWidth, setFitWidth] = useState(0);
  const frameRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(1);
  const ignoreClick = useRef(false);
  const applyZoomRef = useRef<(next: number) => void>(() => {});
  const layout = useMemo(() => chartLayout(), []);
  zoomRef.current = zoom;

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      const width = frame.clientWidth;
      if (width > 0) setFitWidth(width);
      // Always enter mobile in overview mode. This also clears an enlarged
      // chart left over by client-side navigation or hot reload.
      if (width > 0 && window.matchMedia("(max-width: 767px)").matches) {
        zoomRef.current = 1;
        setZoom(1);
        const scroller = scrollerRef.current;
        if (scroller) {
          scroller.dataset.centered = "overview";
          scroller.scrollLeft = 0;
          scroller.scrollTop = 0;
        }
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  // أول تكبير على الموبايل يوسّط المجسم بعد ما العرض يتظبط
  useEffect(() => {
    if (zoom === 1 || fitWidth === 0) return;
    const el = scrollerRef.current;
    if (!el || el.dataset.centered) return;
    el.dataset.centered = "1";
    el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
    el.scrollTop = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
  }, [zoom, fitWidth]);

  applyZoomRef.current = (next: number) => {
    const el = scrollerRef.current;
    const prev = zoomRef.current;
    const clamped = clampZoom(next);
    if (!el || prev <= 0) {
      zoomRef.current = clamped;
      setZoom(clamped);
      return;
    }
    const ratio = clamped / prev;
    delete el.dataset.centered;
    const centerX = el.scrollLeft + el.clientWidth / 2;
    const centerY = el.scrollTop + el.clientHeight / 2;
    zoomRef.current = clamped;
    setZoom(clamped);
    requestAnimationFrame(() => {
      el.scrollLeft = centerX * ratio - el.clientWidth / 2;
      el.scrollTop = centerY * ratio - el.clientHeight / 2;
    });
  };

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const pointers = new Map<number, { x: number; y: number }>();
    let start: { dist: number; zoom: number } | null = null;
    let moved = false;

    const spread = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const down = (event: PointerEvent) => {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) {
        start = { dist: spread(), zoom: zoomRef.current };
        moved = false;
      }
    };
    const move = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2 && start && start.dist > 0) {
        event.preventDefault();
        moved = true;
        applyZoomRef.current(start.zoom * (spread() / start.dist));
      }
    };
    const up = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) {
        if (moved) {
          ignoreClick.current = true;
          window.setTimeout(() => {
            ignoreClick.current = false;
          }, 400);
        }
        start = null;
        moved = false;
      }
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move, { passive: false });
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, []);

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

  function toothAt(event: { clientX: number; clientY: number; currentTarget: SVGSVGElement }) {
    const svg = event.currentTarget;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const local = point.matrixTransform(ctm.inverse());
    const wide = fitWidth > 0 && fitWidth < 768;
    let best: { fdi: string; dist: number } | null = null;
    for (const tooth of layout) {
      const dist = Math.hypot(local.x - tooth.x, local.y - tooth.y);
      const reach = Math.max(tooth.width, tooth.height) / 2 + (wide ? 18 : 8);
      if (dist <= reach && (!best || dist < best.dist)) best = { fdi: tooth.fdi, dist };
    }
    return best?.fdi ?? null;
  }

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
          <div ref={frameRef} className="relative z-10 w-full min-w-0 max-w-full [contain:inline-size]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[12px] text-muted">قرّب عشان الترقيم يبان</span>
              <div className="inline-flex items-center rounded-lg bg-h-ffffff p-0.5 shadow-sm">
                <button
                  type="button"
                  aria-label="تصغير"
                  disabled={zoom <= MIN_ZOOM}
                  onClick={() => applyZoomRef.current(zoomRef.current - 0.5)}
                  className="flex size-11 items-center justify-center rounded-md text-ink disabled:opacity-40"
                >
                  <ZoomOut size={18} />
                </button>
                <button
                  type="button"
                  aria-label="الحجم الأصلي"
                  onClick={() => applyZoomRef.current(1)}
                  className="min-w-14 px-1 text-[13px] font-semibold text-brand"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  aria-label="تكبير"
                  disabled={zoom >= MAX_ZOOM}
                  onClick={() => applyZoomRef.current(zoomRef.current + 0.5)}
                  className="flex size-11 items-center justify-center rounded-md text-ink disabled:opacity-40"
                >
                  <ZoomIn size={18} />
                </button>
              </div>
            </div>
            <div
              ref={scrollerRef}
              className="max-h-[58vh] w-full min-w-0 max-w-full overflow-auto overscroll-contain rounded-lg border border-white/70 bg-white/35 [touch-action:pan-x_pan-y] sm:max-h-[68vh]"
            >
          <svg
            viewBox={`0 0 ${CHART_SIZE.width} ${CHART_SIZE.height}`}
            style={{
              width: `${zoom * 100}%`,
              height: "auto",
              aspectRatio: `${CHART_SIZE.width} / ${CHART_SIZE.height}`,
              maxWidth: "none",
              direction: "ltr",
            }}
            role="group"
            aria-label="مجسم الأسنان"
            className="relative z-10 block max-w-none select-none overflow-hidden"
            onClick={(event) => {
              const fdi = toothAt(event);
              if (fdi) toggle(fdi);
            }}
            onPointerMove={(event) => {
              if (!editable) return;
              setHover(toothAt(event));
            }}
            onPointerLeave={() => setHover(null)}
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
                  <ellipse
                    cx={0}
                    cy={0}
                    rx={tooth.width / 2 + (fitWidth > 0 && fitWidth < 768 ? 18 : 8)}
                    ry={tooth.height / 2 + (fitWidth > 0 && fitWidth < 768 ? 18 : 8)}
                    fill="transparent"
                  />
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
                <g key={`label-${tooth.fdi}`}>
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

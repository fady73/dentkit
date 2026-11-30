import { chartLayout } from "@/lib/domain/teeth";

export function ToothIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M7.5 3C5 3 3.5 5 3.5 7.5c0 2 .8 3.4 1.4 5 .5 1.4.6 3 1 4.6.3 1.4.9 3.4 2.2 3.4 1.5 0 1.6-2.6 2-4.2.2-.8.6-1.3 1.9-1.3s1.7.5 1.9 1.3c.4 1.6.5 4.2 2 4.2 1.3 0 1.9-2 2.2-3.4.4-1.6.5-3.2 1-4.6.6-1.6 1.4-3 1.4-5C20.5 5 19 3 16.5 3c-1.7 0-2.6.8-4.5.8S9.200 3 7.500 3Z" />
    </svg>
  );
}

export function BrandMark({ light }: { light?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 ${light ? "text-white" : "text-brand"}`}>
      <span className={light ? "flex size-10 items-center justify-center rounded-xl bg-h-ffffff p-1" : ""}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/dentkit-logo.png" alt="" width={light ? 36 : 40} height={light ? 36 : 40} />
      </span>
      <span className="text-2xl font-bold">DentKit</span>
    </div>
  );
}

// رسم خطي لقوس أسنان للوحة تسجيل الدخول
export function ArchDrawing() {
  const upper = chartLayout().filter((tooth) => tooth.jaw === "upper");
  return (
    <svg viewBox="0 0 640 280" className="w-full max-w-md" aria-hidden>
      {upper.map((tooth) => (
        <g key={tooth.fdi} transform={`translate(${tooth.x} ${tooth.y}) rotate(${tooth.angle})`}>
          <rect
            x={-tooth.width / 2}
            y={-tooth.height / 2}
            width={tooth.width}
            height={tooth.height}
            rx={tooth.type === "incisor" ? 8 : tooth.type === "molar" ? 11 : 14}
            fill="none"
            stroke="white"
            strokeOpacity="0.4"
            strokeWidth="2"
          />
        </g>
      ))}
    </svg>
  );
}

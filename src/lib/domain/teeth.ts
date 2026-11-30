// مجسم الأسنان: ترقيم FDI، أنواع الأسنان، الكوبري، وهندسة رسم القوسين من فوق.

export type Jaw = "upper" | "lower";
export type ToothType = "molar" | "premolar" | "canine" | "incisor";

// من شمال الشاشة لليمين. المخطط ما بينعكسش مع اتجاه العربي: ده منظر الدكتور قدام المريض.
export const UPPER_ORDER = [
  "18", "17", "16", "15", "14", "13", "12", "11",
  "21", "22", "23", "24", "25", "26", "27", "28",
] as const;

export const LOWER_ORDER = [
  "48", "47", "46", "45", "44", "43", "42", "41",
  "31", "32", "33", "34", "35", "36", "37", "38",
] as const;

export const ALL_TEETH: readonly string[] = [...UPPER_ORDER, ...LOWER_ORDER];

export function isValidFdi(value: string): boolean {
  return ALL_TEETH.includes(value);
}

export function jawOf(fdi: string): Jaw {
  return (UPPER_ORDER as readonly string[]).includes(fdi) ? "upper" : "lower";
}

export function toothType(fdi: string): ToothType {
  const position = Number(fdi[1]);
  if (position <= 2) return "incisor";
  if (position === 3) return "canine";
  if (position <= 5) return "premolar";
  return "molar";
}

// نضيف الأسنان الصالحة بس، من غير تكرار، بترتيب المجسم
export function normalizeTeeth(input: readonly string[]): string[] {
  const set = new Set(input.filter(isValidFdi));
  return ALL_TEETH.filter((tooth) => set.has(tooth));
}

// الكوبري: سنة واحدة بين سنتين مختارتين (11 و 13 يخلي 12 جسر)
export function bridgePontics(selected: readonly string[]): string[] {
  const set = new Set(selected.filter(isValidFdi));
  const pontics: string[] = [];
  for (const order of [UPPER_ORDER, LOWER_ORDER]) {
    for (let i = 0; i + 2 < order.length; i++) {
      if (set.has(order[i]) && set.has(order[i + 2]) && !set.has(order[i + 1])) {
        pontics.push(order[i + 1]);
      }
    }
  }
  return pontics;
}

// ترقيم Universal (1 إلى 32): بيبدأ من ضرس العقل العلوي الأيمن (18 = 1) وبيلف لحد السفلي الأيمن (48 = 32)
export function fdiToUniversal(fdi: string): number | null {
  if (!isValidFdi(fdi)) return null;
  const quadrant = Number(fdi[0]);
  const position = Number(fdi[1]);
  switch (quadrant) {
    case 1:
      return 9 - position;
    case 2:
      return 8 + position;
    case 3:
      return 25 - position;
    default:
      return 24 + position;
  }
}

export function universalToFdi(universal: number): string | null {
  if (!Number.isInteger(universal) || universal < 1 || universal > 32) return null;
  if (universal <= 8) return `1${9 - universal}`;
  if (universal <= 16) return `2${universal - 8}`;
  if (universal <= 24) return `3${25 - universal}`;
  return `4${universal - 24}`;
}

// أرقام Universal للأسنان المختارة، مرتّبة من 1 لـ 32
export function formatTeethUniversal(teeth: readonly string[]): string {
  return normalizeTeeth(teeth)
    .map((tooth) => fdiToUniversal(tooth))
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b)
    .join("، ");
}

export function teethOfJaw(jaw: Jaw): string[] {
  return [...(jaw === "upper" ? UPPER_ORDER : LOWER_ORDER)];
}

// "14، 15" أو "11–13" لما تكون ثلاث أسنان متتالية أو أكتر
export function formatTeeth(teeth: readonly string[]): string {
  const selected = new Set(normalizeTeeth(teeth));
  const parts: string[] = [];

  for (const order of [UPPER_ORDER, LOWER_ORDER]) {
    const run: string[] = [];
    const flush = () => {
      if (run.length >= 3) {
        const first = run[0];
        const last = run[run.length - 1];
        const [low, high] = Number(first) < Number(last) ? [first, last] : [last, first];
        parts.push(`${low}–${high}`);
      } else {
        // من القريب للأصغر رقماً كما بتظهر في الجداول
        parts.push(...[...run].sort((a, b) => Number(a) - Number(b)));
      }
      run.length = 0;
    };
    for (const tooth of order) {
      if (selected.has(tooth)) run.push(tooth);
      else if (run.length) flush();
    }
    if (run.length) flush();
  }
  return parts.join("، ");
}

// ============ الهندسة ============

export const CHART_SIZE = { width: 640, height: 460 } as const;

const TOOTH_SIZE: Record<ToothType, { w: number; h: number }> = {
  molar: { w: 42, h: 38 },
  premolar: { w: 32, h: 32 },
  canine: { w: 28, h: 40 },
  incisor: { w: 24, h: 40 },
};

export type ToothGeometry = {
  fdi: string;
  jaw: Jaw;
  type: ToothType;
  x: number;
  y: number;
  /** زاوية القوس بالدرجات. للفك السفلي مقلوبة */
  angle: number;
  width: number;
  height: number;
  labelX: number;
  labelY: number;
};

const ARC = {
  centerX: CHART_SIZE.width / 2,
  apexY: 52,
  radiusX: 250,
  radiusY: 190,
  maxAngle: (80 * Math.PI) / 180,
  gap: 2,
  samples: 800,
};

function arcPoint(phi: number) {
  return {
    x: ARC.centerX + ARC.radiusX * Math.sin(phi),
    y: ARC.apexY + ARC.radiusY * (1 - Math.cos(phi)),
  };
}

function arcTangentAngle(phi: number) {
  return Math.atan2(ARC.radiusY * Math.sin(phi), ARC.radiusX * Math.cos(phi));
}

function buildArcTable() {
  const phis: number[] = [];
  const lengths: number[] = [];
  let total = 0;
  let previous = arcPoint(-ARC.maxAngle);
  for (let i = 0; i <= ARC.samples; i++) {
    const phi = -ARC.maxAngle + (2 * ARC.maxAngle * i) / ARC.samples;
    const current = arcPoint(phi);
    total += Math.hypot(current.x - previous.x, current.y - previous.y);
    phis.push(phi);
    lengths.push(total);
    previous = current;
  }
  return { phis, lengths, total };
}

function phiAtLength(table: ReturnType<typeof buildArcTable>, s: number) {
  const { phis, lengths } = table;
  if (s <= 0) return phis[0];
  if (s >= table.total) return phis[phis.length - 1];
  let low = 0;
  let high = lengths.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (lengths[mid] < s) low = mid;
    else high = mid;
  }
  const span = lengths[high] - lengths[low] || 1;
  const t = (s - lengths[low]) / span;
  return phis[low] + (phis[high] - phis[low]) * t;
}

let cachedLayout: ToothGeometry[] | null = null;

// الفك العلوي حرف U مقلوب، والسفلي هو نفس القوس معكوس رأسياً.
export function chartLayout(): ToothGeometry[] {
  if (cachedLayout) return cachedLayout;

  const table = buildArcTable();
  const sizes = UPPER_ORDER.map((fdi) => TOOTH_SIZE[toothType(fdi)]);
  const widthSum = sizes.reduce((sum, size) => sum + size.w, 0);
  const gaps = ARC.gap * (UPPER_ORDER.length - 1);
  const scale = Math.min(1, (table.total - 24 - gaps) / widthSum);
  const used = widthSum * scale + gaps;

  const upper: ToothGeometry[] = [];
  const lower: ToothGeometry[] = [];
  let cursor = (table.total - used) / 2;

  UPPER_ORDER.forEach((fdi, index) => {
    const type = toothType(fdi);
    const width = sizes[index].w * scale;
    const height = sizes[index].h * scale;
    const phi = phiAtLength(table, cursor + width / 2);
    cursor += width + ARC.gap;

    const point = arcPoint(phi);
    const theta = arcTangentAngle(phi);
    const offset = height / 2 + 13;

    upper.push({
      fdi,
      jaw: "upper",
      type,
      x: point.x,
      y: point.y,
      angle: (theta * 180) / Math.PI,
      width,
      height,
      labelX: point.x + Math.sin(theta) * offset,
      labelY: point.y - Math.cos(theta) * offset,
    });

    const lowerFdi = LOWER_ORDER[index];
    lower.push({
      fdi: lowerFdi,
      jaw: "lower",
      type,
      x: point.x,
      y: CHART_SIZE.height - point.y,
      angle: (-theta * 180) / Math.PI,
      width,
      height,
      labelX: point.x + Math.sin(theta) * offset,
      labelY: CHART_SIZE.height - (point.y - Math.cos(theta) * offset),
    });
  });

  cachedLayout = [...upper, ...lower];
  return cachedLayout;
}

// ============ مساحة الضغط ============

/**
 * نص قطر الدايرة اللي بتستقبل الضغط حوالين كل سنة (فوق الرسمة نفسها).
 * بتكبر لحد `pad` بس ما تعدّيش نص المسافة لأقرب سنة، فدايرتين عمرهم ما يتداخلوا،
 * والضغطة بتروح للسنة اللي اتداس عليها بس (مفيش "15 بيختار 16").
 */
export function toothHitRadii(layout: readonly ToothGeometry[], pad: number): Map<string, number> {
  const radii = new Map<string, number>();
  for (const tooth of layout) {
    let nearest = Infinity;
    for (const other of layout) {
      if (other.fdi === tooth.fdi) continue;
      nearest = Math.min(nearest, Math.hypot(other.x - tooth.x, other.y - tooth.y));
    }
    const wanted = Math.max(tooth.width, tooth.height) / 2 + pad;
    radii.set(tooth.fdi, Math.max(4, Math.min(wanted, nearest / 2 - 0.5)));
  }
  return radii;
}

/** السنة اللي النقطة دي جوه دايرة ضغطها (أو null). الدواير مش متداخلة، فالنتيجة واحدة بس. */
export function toothAtPoint(
  layout: readonly ToothGeometry[],
  radii: ReadonlyMap<string, number>,
  x: number,
  y: number,
): string | null {
  for (const tooth of layout) {
    if (Math.hypot(x - tooth.x, y - tooth.y) <= (radii.get(tooth.fdi) ?? 0)) return tooth.fdi;
  }
  return null;
}

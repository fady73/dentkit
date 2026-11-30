import { describe, expect, it } from "vitest";
import { CHART_SIZE, LOWER_ORDER, UPPER_ORDER, chartLayout, fdiToUniversal, toothAtPoint, toothHitRadii } from "./teeth";

const layout = chartLayout();
const ALL = [...UPPER_ORDER, ...LOWER_ORDER];

describe("mapping رسمة الأسنان", () => {
  it("كل رقم FDI موجود مرة واحدة بالظبط (الـ aria-label = رقم السنة)", () => {
    expect(layout.map((t) => t.fdi).sort()).toEqual([...ALL].sort());
    expect(new Set(layout.map((t) => t.fdi)).size).toBe(32);
  });

  it("يمين المريض على شمال الشاشة: الأرقام بتمشي من الشمال لليمين بالترتيب", () => {
    for (const order of [UPPER_ORDER, LOWER_ORDER]) {
      const xs = order.map((fdi) => layout.find((t) => t.fdi === fdi)!.x);
      for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    }
  });

  it("الفك العلوي فوق والسفلي تحت، وكل سنة فوق نظيرتها", () => {
    for (let i = 0; i < 16; i++) {
      const upper = layout.find((t) => t.fdi === UPPER_ORDER[i])!;
      const lower = layout.find((t) => t.fdi === LOWER_ORDER[i])!;
      expect(upper.y).toBeLessThan(CHART_SIZE.height / 2);
      expect(lower.y).toBeGreaterThan(CHART_SIZE.height / 2);
      expect(lower.x).toBeCloseTo(upper.x);
    }
  });

  it("الترقيم الأمريكي: 18→1، 11→8، 21→9، 28→16، 38→17، 48→32", () => {
    expect(fdiToUniversal("18")).toBe(1);
    expect(fdiToUniversal("11")).toBe(8);
    expect(fdiToUniversal("21")).toBe(9);
    expect(fdiToUniversal("28")).toBe(16);
    expect(fdiToUniversal("38")).toBe(17);
    expect(fdiToUniversal("48")).toBe(32);
  });
});

describe("مساحة الضغط", () => {
  for (const pad of [8, 18]) {
    const radii = toothHitRadii(layout, pad);

    it(`(pad ${pad}) دواير الضغط عمرها ما تتداخل، فضغطة واحدة = سنة واحدة`, () => {
      for (const a of layout) {
        for (const b of layout) {
          if (a.fdi >= b.fdi) continue;
          const distance = Math.hypot(a.x - b.x, a.y - b.y);
          expect(radii.get(a.fdi)! + radii.get(b.fdi)!).toBeLessThan(distance);
        }
      }
    });

    it(`(pad ${pad}) الضغط على نص أي سنة بيختار السنة دي بس (15 ما بيختارش 16، و11 ما بيختارش 21)`, () => {
      for (const tooth of layout) expect(toothAtPoint(layout, radii, tooth.x, tooth.y)).toBe(tooth.fdi);
    });

    it(`(pad ${pad}) الضغط في المسافة بين 11 و21 بيختار سنة واحدة بالكتير`, () => {
      const a = layout.find((t) => t.fdi === "11")!;
      const b = layout.find((t) => t.fdi === "21")!;
      for (let k = 0; k <= 10; k++) {
        const x = a.x + ((b.x - a.x) * k) / 10;
        const y = a.y + ((b.y - a.y) * k) / 10;
        const hits = layout.filter((t) => Math.hypot(x - t.x, y - t.y) <= radii.get(t.fdi)!);
        expect(hits.length).toBeLessThanOrEqual(1);
      }
    });
  }
});

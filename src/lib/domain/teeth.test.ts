import { describe, expect, it } from "vitest";
import {
  ALL_TEETH,
  CHART_SIZE,
  bridgePontics,
  chartLayout,
  fdiToUniversal,
  formatTeeth,
  formatTeethUniversal,
  universalToFdi,
  isValidFdi,
  jawOf,
  normalizeTeeth,
  toothType,
} from "./teeth";

describe("أنواع الأسنان وأرقام FDI", () => {
  it("في 32 سنة", () => {
    expect(ALL_TEETH).toHaveLength(32);
  });

  it("الضروس والضواحك والأنياب والقواطع", () => {
    expect(toothType("16")).toBe("molar");
    expect(toothType("38")).toBe("molar");
    expect(toothType("14")).toBe("premolar");
    expect(toothType("45")).toBe("premolar");
    expect(toothType("13")).toBe("canine");
    expect(toothType("33")).toBe("canine");
    expect(toothType("11")).toBe("incisor");
    expect(toothType("42")).toBe("incisor");
  });

  it("الفك العلوي والسفلي", () => {
    expect(jawOf("11")).toBe("upper");
    expect(jawOf("28")).toBe("upper");
    expect(jawOf("31")).toBe("lower");
    expect(jawOf("48")).toBe("lower");
  });

  it("يرفض الأرقام الغلط", () => {
    expect(isValidFdi("19")).toBe(false);
    expect(isValidFdi("50")).toBe(false);
    expect(isValidFdi("abc")).toBe(false);
  });

  it("normalizeTeeth يشيل المكرر والغلط ويرتّب", () => {
    expect(normalizeTeeth(["15", "14", "14", "99", "x"])).toEqual(["15", "14"]);
  });
});

describe("ترقيم Universal", () => {
  it("نقط الحدود في الأربع أرباع", () => {
    expect(fdiToUniversal("18")).toBe(1);
    expect(fdiToUniversal("11")).toBe(8);
    expect(fdiToUniversal("21")).toBe(9);
    expect(fdiToUniversal("28")).toBe(16);
    expect(fdiToUniversal("38")).toBe(17);
    expect(fdiToUniversal("31")).toBe(24);
    expect(fdiToUniversal("41")).toBe(25);
    expect(fdiToUniversal("48")).toBe(32);
  });

  it("كل سنة ليها رقم Universal مختلف من 1 لـ 32 والعكس صحيح", () => {
    const numbers = ALL_TEETH.map((tooth) => fdiToUniversal(tooth));
    expect(new Set(numbers).size).toBe(32);
    expect([...numbers].sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual(Array.from({ length: 32 }, (_, i) => i + 1));
    for (const tooth of ALL_TEETH) {
      expect(universalToFdi(fdiToUniversal(tooth) as number)).toBe(tooth);
    }
  });

  it("قيم غير صالحة", () => {
    expect(fdiToUniversal("19")).toBeNull();
    expect(universalToFdi(0)).toBeNull();
    expect(universalToFdi(33)).toBeNull();
    expect(universalToFdi(1.5)).toBeNull();
  });

  it("تنسيق الأسنان المختارة", () => {
    expect(formatTeethUniversal(["14", "15"])).toBe("4، 5");
    expect(formatTeethUniversal(["31", "11"])).toBe("8، 24");
    expect(formatTeethUniversal([])).toBe("");
  });
});

describe("الكوبري", () => {
  it("11 و 13 يخلوا 12 جسر", () => {
    expect(bridgePontics(["11", "13"])).toEqual(["12"]);
  });

  it("سنتين متجاورتين مفيش بينهم جسر", () => {
    expect(bridgePontics(["14", "15"])).toEqual([]);
  });

  it("السنة المختارة نفسها مش جسر", () => {
    expect(bridgePontics(["11", "12", "13"])).toEqual([]);
  });

  it("الفك السفلي بنفس القاعدة", () => {
    expect(bridgePontics(["34", "36"])).toEqual(["35"]);
  });

  it("الفكين مش بيتخلطوا", () => {
    expect(bridgePontics(["11", "43"])).toEqual([]);
  });

  it("يعدّي خط المنتصف", () => {
    expect(bridgePontics(["12", "21"])).toEqual(["11"]);
  });
});

describe("formatTeeth", () => {
  it("سنتين = قائمة", () => {
    expect(formatTeeth(["15", "14"])).toBe("14، 15");
  });

  it("ثلاث متتالية = مدى", () => {
    expect(formatTeeth(["11", "12", "13"])).toBe("11–13");
  });

  it("فكين مع بعض", () => {
    expect(formatTeeth(["14", "46"])).toBe("14، 46");
  });
});

describe("chartLayout", () => {
  const layout = chartLayout();

  it("32 سنة بكل الأرقام", () => {
    expect(layout).toHaveLength(32);
    expect(new Set(layout.map((tooth) => tooth.fdi)).size).toBe(32);
  });

  it("كله جوه البطاقة 640×460 بما فيها الأرقام", () => {
    for (const tooth of layout) {
      expect(tooth.x).toBeGreaterThan(0);
      expect(tooth.x).toBeLessThan(CHART_SIZE.width);
      expect(tooth.y).toBeGreaterThan(0);
      expect(tooth.y).toBeLessThan(CHART_SIZE.height);
      expect(tooth.labelX).toBeGreaterThan(0);
      expect(tooth.labelX).toBeLessThan(CHART_SIZE.width);
      expect(tooth.labelY).toBeGreaterThan(0);
      expect(tooth.labelY).toBeLessThan(CHART_SIZE.height);
    }
  });

  it("الفك العلوي من 18 لـ 28 من الشمال لليمين", () => {
    const upper = layout.filter((tooth) => tooth.jaw === "upper");
    expect(upper.map((tooth) => tooth.fdi).slice(0, 2)).toEqual(["18", "17"]);
    const xs = upper.map((tooth) => tooth.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  it("الفك السفلي من 48 لـ 38", () => {
    const lower = layout.filter((tooth) => tooth.jaw === "lower");
    expect(lower[0].fdi).toBe("48");
    expect(lower[15].fdi).toBe("38");
  });

  it("القواطع في أعلى قوس الفك العلوي (قيمة y أصغر من الضروس)", () => {
    const find = (fdi: string) => layout.find((tooth) => tooth.fdi === fdi)!;
    expect(find("11").y).toBeLessThan(find("16").y);
    expect(find("31").y).toBeGreaterThan(find("36").y);
  });

  it("الفكين مفصولين بمسافة (مفيش تداخل)", () => {
    const upperBottom = Math.max(...layout.filter((t) => t.jaw === "upper").map((t) => t.y + t.height / 2));
    const lowerTop = Math.min(...layout.filter((t) => t.jaw === "lower").map((t) => t.y - t.height / 2));
    expect(lowerTop).toBeGreaterThan(upperBottom - 1);
  });

  it("عرض كل سنة حسب نوعها", () => {
    const find = (fdi: string) => layout.find((tooth) => tooth.fdi === fdi)!;
    expect(find("16").width).toBeGreaterThan(find("14").width);
    expect(find("14").width).toBeGreaterThan(find("13").width);
    expect(find("13").width).toBeGreaterThan(find("11").width);
  });
});

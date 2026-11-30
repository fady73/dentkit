import { describe, expect, it } from "vitest";
import { fitWithin, shrinkImage } from "./image-shrink";

describe("fitWithin", () => {
  it("بيصغّر أطول ضلع للحد ويحافظ على النسبة", () => {
    expect(fitWithin(4000, 3000, 1800)).toEqual({ width: 1800, height: 1350 });
    expect(fitWithin(3000, 4000, 1800)).toEqual({ width: 1350, height: 1800 });
  });

  it("مابيكبّرش الصورة الصغيرة", () => {
    expect(fitWithin(800, 600, 1800)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1800, 1000, 1800)).toEqual({ width: 1800, height: 1000 });
  });
});

describe("shrinkImage", () => {
  it("برّه المتصفح بيرجّع نفس الملف من غير ما يقع", async () => {
    const file = new File([new Uint8Array(2 * 1024 * 1024)], "big.jpg", { type: "image/jpeg" });
    expect(await shrinkImage(file)).toBe(file);
  });
});

import { describe, expect, it } from "vitest";
import { parsePriceInput, resolvePrice } from "./pricing";

describe("resolvePrice", () => {
  it("سعر الدكتور أولاً", () => {
    expect(resolvePrice({ doctorPrice: 1800, defaultPrice: 2000 })).toBe(1800);
  });

  it("بدون سعر دكتور يرجع الافتراضي", () => {
    expect(resolvePrice({ doctorPrice: null, defaultPrice: 2000 })).toBe(2000);
    expect(resolvePrice({ doctorPrice: undefined, defaultPrice: 2000 })).toBe(2000);
  });

  it("سعر دكتور بصفر يتحترم", () => {
    expect(resolvePrice({ doctorPrice: 0, defaultPrice: 2000 })).toBe(0);
  });
});

describe("parsePriceInput", () => {
  it("فاضي = افتراضي", () => {
    expect(parsePriceInput("  ")).toEqual({ ok: true, value: null });
  });

  it("رقم عادي وبفواصل", () => {
    expect(parsePriceInput("1,800")).toEqual({ ok: true, value: 1800 });
    expect(parsePriceInput("1800.5")).toEqual({ ok: true, value: 1800.5 });
  });

  it("أرقام عربية", () => {
    expect(parsePriceInput("١٨٠٠")).toEqual({ ok: true, value: 1800 });
  });

  it("يرفض السالب والنص", () => {
    expect(parsePriceInput("-5").ok).toBe(false);
    expect(parsePriceInput("abc").ok).toBe(false);
  });
});

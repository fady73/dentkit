import { describe, expect, it } from "vitest";
import { PUSH_RESYNC_MS, needsServerSync } from "./push-env";

describe("needsServerSync", () => {
  const now = 1_800_000_000_000;

  it("توكن جديد أو أول مرة → لازم نسجل", () => {
    expect(needsServerSync("new", "old", String(now), now)).toBe(true);
    expect(needsServerSync("t", null, null, now)).toBe(true);
    expect(needsServerSync("t", "t", null, now)).toBe(true);
    expect(needsServerSync("t", "t", "garbage", now)).toBe(true);
  });

  it("نفس التوكن واتسجل قريب → مفيش طلب للسيرفر", () => {
    expect(needsServerSync("t", "t", String(now - 60_000), now)).toBe(false);
  });

  it("بيتعاد بعد يوم، أو لو ساعة الجهاز رجعت لورا", () => {
    expect(needsServerSync("t", "t", String(now - PUSH_RESYNC_MS), now)).toBe(true);
    expect(needsServerSync("t", "t", String(now + 60_000), now)).toBe(true);
  });
});

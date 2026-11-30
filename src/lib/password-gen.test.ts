import { describe, expect, it } from "vitest";
import { generatePassword } from "./password-gen";

function seeded(seed: number) {
  let state = seed;
  return (length: number) => {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i += 1) {
      state = (state * 1664525 + 1013904223) % 4294967296;
      out[i] = state >>> 24;
    }
    return out;
  };
}

describe("generatePassword", () => {
  it("12 حرف افتراضيًا، وفيها صغير وكبير ورقم، ومن غير حروف متشابهة", () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const password = generatePassword(12, seeded(seed));
      expect(password).toHaveLength(12);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[2-9]/);
      expect(password).not.toMatch(/[0O1lI]/);
    }
  });

  it("مش أقل من 8 حتى لو طلبت أقل", () => {
    expect(generatePassword(3, seeded(7))).toHaveLength(8);
  });

  it("باسوردات مختلفة مع مصدر عشوائي حقيقي", () => {
    expect(new Set(Array.from({ length: 50 }, () => generatePassword())).size).toBe(50);
  });
});

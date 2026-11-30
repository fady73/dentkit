import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

describe("crypto", () => {
  const original = process.env.WHATSAPP_TOKEN_KEY;

  beforeEach(() => {
    process.env.WHATSAPP_TOKEN_KEY = "test-key-one";
  });

  afterEach(() => {
    process.env.WHATSAPP_TOKEN_KEY = original;
  });

  it("يرجّع النص الأصلي بعد الفك", () => {
    const token = "EAAG-example-token-123";
    const encrypted = encryptSecret(token);
    expect(encrypted).not.toContain(token);
    expect(decryptSecret(encrypted)).toBe(token);
  });

  it("كل تشفير بيطلع مختلف (IV عشوائي)", () => {
    expect(encryptSecret("same")).not.toBe(encryptSecret("same"));
  });

  it("الفك بمفتاح غلط بيفشل", () => {
    const encrypted = encryptSecret("secret");
    process.env.WHATSAPP_TOKEN_KEY = "another-key";
    expect(() => decryptSecret(encrypted)).toThrow();
  });

  it("لو المفتاح مش موجود بيفشل بوضوح", () => {
    delete process.env.WHATSAPP_TOKEN_KEY;
    expect(() => encryptSecret("x")).toThrow("WHATSAPP_TOKEN_KEY");
  });
});

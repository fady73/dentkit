import { describe, expect, it } from "vitest";
import { formatPhone, isEgyptianMobile, toWhatsAppNumber, whatsAppLink } from "./phone";

describe("phone", () => {
  it("موبايل مصري صالح", () => {
    expect(isEgyptianMobile("01012345678")).toBe(true);
    expect(isEgyptianMobile("0101 234 5678")).toBe(true);
    expect(isEgyptianMobile("٠١٠١٢٣٤٥٦٧٨")).toBe(true);
    expect(isEgyptianMobile("+201012345678")).toBe(true);
    expect(isEgyptianMobile("+20 101 234 5678")).toBe(true);
  });

  it("يرفض الغلط", () => {
    expect(isEgyptianMobile("0101234567")).toBe(false);
    expect(isEgyptianMobile("02012345678")).toBe(false);
    expect(isEgyptianMobile("")).toBe(false);
  });

  it("رقم واتساب دولي", () => {
    expect(toWhatsAppNumber("01012345678")).toBe("201012345678");
    expect(toWhatsAppNumber("+201012345678")).toBe("201012345678");
    expect(toWhatsAppNumber("00201012345678")).toBe("201012345678");
  });

  it("رابط واتساب بنص مشفّر", () => {
    const link = whatsAppLink("01012345678", "طلب A-1042");
    expect(link.startsWith("https://wa.me/201012345678?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1])).toBe("طلب A-1042");
  });

  it("تنسيق العرض", () => {
    expect(formatPhone("01000000000")).toBe("0100 000 0000");
  });
});

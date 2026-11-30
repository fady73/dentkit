import { describe, expect, it } from "vitest";
import { orderQuantity } from "./pricing";

// لازم تفضل مطابقة لـ order_quantity في migration 028 (الداتابيز هي اللي بتحسب الكمية فعلاً)
describe("orderQuantity", () => {
  it("بالسن: الكمية = عدد الأسنان", () => {
    expect(orderQuantity({ unitType: "per_tooth", includePontics: false, teeth: ["11", "12"], pontics: [] })).toBe(2);
  });

  it("بالسن مع الكوبري: البدائل بتتحسب لو النوع بيشملها", () => {
    expect(orderQuantity({ unitType: "per_tooth", includePontics: true, teeth: ["14", "16"], pontics: ["15"] })).toBe(3);
  });

  it("بالسن من غير الكوبري: البدائل ما بتتحسبش لو النوع مش بيشملها", () => {
    expect(orderQuantity({ unitType: "per_tooth", includePontics: false, teeth: ["14", "16"], pontics: ["15"] })).toBe(2);
  });

  it("بالفك: كل فك بيتحسب مرة واحدة (علوي = 1 و2 و5 و6، والباقي سفلي)", () => {
    expect(orderQuantity({ unitType: "per_jaw", includePontics: false, teeth: ["11", "21", "31"], pontics: [] })).toBe(2);
    expect(orderQuantity({ unitType: "per_jaw", includePontics: false, teeth: ["11", "12"], pontics: [] })).toBe(1);
    expect(orderQuantity({ unitType: "per_jaw", includePontics: false, teeth: ["31", "41"], pontics: [] })).toBe(1);
    expect(orderQuantity({ unitType: "per_jaw", includePontics: false, teeth: ["16", "36"], pontics: [] })).toBe(2);
  });

  it("بالحالة: دايمًا 1", () => {
    expect(orderQuantity({ unitType: "per_case", includePontics: true, teeth: ["11", "12", "13"], pontics: ["12"] })).toBe(1);
  });

  it("مفيش أسنان: الحد الأدنى 1", () => {
    expect(orderQuantity({ unitType: "per_tooth", includePontics: false, teeth: [], pontics: [] })).toBe(1);
  });
});

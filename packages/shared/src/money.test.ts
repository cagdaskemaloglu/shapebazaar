import { describe, expect, it } from "vitest";
import { formatTRY } from "./money";

describe("formatTRY", () => {
  it("her dilde ₺ gösterir (tahsilat TL)", () => {
    expect(formatTRY(1234, "tr")).toContain("₺");
    expect(formatTRY(1234, "en")).toContain("₺");
    expect(formatTRY(1234, "en")).not.toContain("$");
  });
  it("tutarı değiştirmez (kur çevrimi yok)", () => {
    expect(formatTRY(1234, "en").replace(/[^\d]/g, "")).toBe("1234");
    expect(formatTRY(131.12, "tr").replace(/[^\d]/g, "")).toBe("13112");
    expect(formatTRY(131.1, "en").replace(/[^\d]/g, "")).toBe("13110");
  });
  it("kuruş yoksa ondalık göstermez", () => {
    expect(formatTRY(150, "tr").replace(/\s/g, "")).toBe("₺150");
    expect(formatTRY(150, "en")).toBe("₺150");
  });
});

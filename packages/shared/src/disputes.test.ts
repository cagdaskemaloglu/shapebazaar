import { describe, expect, it } from "vitest";
import { canOpenDispute, validateDispute } from "./disputes";

describe("validateDispute", () => {
  it("geçerli neden ve açıklamayı kabul eder (boşlukları kırpar)", () => {
    expect(validateDispute("damaged", "  kırık geldi, köşesi yok  ")).toEqual({ ok: true, value: { reason: "damaged", description: "kırık geldi, köşesi yok" } });
  });
  it("bilinmeyen nedeni ve kısa/uzun açıklamayı reddeder", () => {
    expect(validateDispute("refund_me", "yeterince uzun bir açıklama")).toEqual({ ok: false, code: "INVALID_REASON" });
    expect(validateDispute("other", "kısa")).toEqual({ ok: false, code: "INVALID_DESCRIPTION" });
    expect(validateDispute("other", "x".repeat(2001))).toEqual({ ok: false, code: "INVALID_DESCRIPTION" });
  });
});

describe("canOpenDispute", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  it("kargodaki siparişte açılır, hazırlanan siparişte açılmaz", () => {
    expect(canOpenDispute({ status: "shipped" }, now)).toBe(true);
    expect(canOpenDispute({ status: "paid" }, now)).toBe(false);
  });
  it("teslimden sonra 30 gün açık kalır", () => {
    expect(canOpenDispute({ status: "delivered", delivered_at: "2026-11-20T12:00:00Z" }, now)).toBe(true);
    expect(canOpenDispute({ status: "delivered", delivered_at: "2026-11-17T12:00:00Z" }, now)).toBe(false);
  });
});

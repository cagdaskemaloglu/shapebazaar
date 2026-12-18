import { describe, expect, it } from "vitest";
import { lateReason, STANDARD_SHIP_DAYS } from "./delays";

const NOW = Date.parse("2026-12-18T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const std = (o: Record<string, unknown> = {}) => ({ status: "paid", order_type: "standard", paid_at: daysAgo(1), due_at: null, ...o });

describe("lateReason", () => {
  it("standart: ödemeden 5 gün sonra kargolanmamışsa gecikmiş", () => {
    expect(lateReason(std({ paid_at: daysAgo(STANDARD_SHIP_DAYS - 1) }), [], NOW)).toBeNull();
    expect(lateReason(std({ paid_at: daysAgo(STANDARD_SHIP_DAYS + 0.1) }), [], NOW)).toBe("standard_overdue");
    expect(lateReason(std({ status: "in_print", paid_at: daysAgo(9) }), [], NOW)).toBe("standard_overdue");
  });

  it("kargoda/teslim/iptal/ödenmemiş sipariş gecikmiş sayılmaz", () => {
    for (const status of ["shipped", "delivered", "cancelled", "refunded", "pending"]) {
      expect(lateReason(std({ status, paid_at: daysAgo(20) }), [], NOW)).toBeNull();
    }
    expect(lateReason(std({ paid_at: null }), [], NOW)).toBeNull();
  });

  it("tarihli: süresi geçmiş ve kargolanmamış parti; kargolanmış/iptal parti saymaz", () => {
    const o = { status: "in_print", order_type: "scheduled", paid_at: daysAgo(10), due_at: daysAgo(-5) };
    expect(lateReason(o, [{ status: "printing", ship_by: daysAgo(-1) }], NOW)).toBeNull();
    expect(lateReason(o, [{ status: "printing", ship_by: daysAgo(0.5) }], NOW)).toBe("batch_overdue");
    expect(lateReason(o, [{ status: "done", ship_by: daysAgo(2) }, { status: "failed", ship_by: daysAgo(2) }], NOW)).toBeNull();
    expect(lateReason({ ...o, due_at: daysAgo(1) }, [], NOW)).toBe("due_passed");
  });
});

import { describe, it, expect } from "vitest";
import {
  planCart,
  unitsPerPlate, plateHours, planOrder, rushSurchargeRate, shippingDaysBetween, printerCapacityFor,
  type PrinterCapacity, type PartSpec,
} from "./planner";

const BED = { bedX: 220, bedY: 220, bedZ: 250 };
const part: PartSpec = { x: 40, y: 40, z: 30, grams: 20, material: "PLA" };

const istanbul: PrinterCapacity = { printerId: "ist", city: "İstanbul", machines: [{ ...BED, count: 2, materials: ["PLA", "PETG"] }], reliability: 0.9 };
const ankara: PrinterCapacity   = { printerId: "ank", city: "Ankara",   machines: [{ ...BED, count: 1, materials: ["PLA"] }], reliability: 0.8 };
const farm: PrinterCapacity     = { printerId: "farm", city: "İzmir",   machines: [{ ...BED, count: 10, materials: ["PLA"] }], reliability: 0.7 };

describe("tabla yerleşimi", () => {
  it("40×40 mm parça 220×220 tablaya 4×4 = 16 adet", () => {
    expect(unitsPerPlate(part, BED)).toBe(16);
  });
  it("döndürme denenir, sonuç yönden bağımsız", () => {
    const bed = { bedX: 200, bedY: 100, bedZ: 100 };
    expect(unitsPerPlate({ x: 60, y: 30, z: 10 }, bed)).toBe(6);
    expect(unitsPerPlate({ x: 30, y: 60, z: 10 }, bed)).toBe(6);
  });
  it("tablayı tam dolduran parça 1 adet; yüksekliği aşan 0", () => {
    expect(unitsPerPlate({ x: 220, y: 220, z: 10 }, BED)).toBe(1);
    expect(unitsPerPlate({ x: 10, y: 10, z: 300 }, BED)).toBe(0);
    expect(unitsPerPlate({ x: 230, y: 10, z: 10 }, BED)).toBe(0); // 230 mm iki yönde de tablayı aşar
  });
  it("plaka süresi = gram / verim + hazırlık", () => {
    expect(plateHours(16, 20)).toBeCloseTo(16 * 20 / 12 + 0.5);
  });
});

describe("kargo ve acil teslim", () => {
  it("aynı şehir 1 gün, değilse 2 gün (büyük/küçük harf ve Türkçe karakter duyarsız)", () => {
    expect(shippingDaysBetween("Ankara", "ankara")).toBe(1);
    expect(shippingDaysBetween("İstanbul", "istanbul")).toBe(1);
    expect(shippingDaysBetween("İzmir", "Ankara")).toBe(2);
    expect(shippingDaysBetween(null, "Ankara")).toBe(2);
  });
  it("acil teslim farkı", () => {
    expect(rushSurchargeRate(3)).toBe(0.25);
    expect(rushSurchargeRate(5)).toBe(0.10);
    expect(rushSurchargeRate(6)).toBe(0);
  });
});

describe("planOrder — 30 adet / 3 gün (1 üretim + 2 kargo günü)", () => {
  it("plaka 1 günlük pencereye sığmıyorsa kısmi plaka sayılır", () => {
    // plaka (16 adet) ≈ 27,2 saat > 16 saat → makine başına 1 günde 9 adet
    expect(printerCapacityFor(istanbul, part, 3, "Ankara").units).toBe(18);
    // Ankara'daki alıcıya Ankara'daki yazıcı: 1 gün kargo → 2 üretim günü
    expect(printerCapacityFor(ankara, part, 3, "Ankara").units).toBe(18);
  });

  it("tek yazıcı yetmezse en az sayıda yazıcıya böler", () => {
    const r = planOrder({ part, quantity: 30, deliveryDays: 3, buyerCity: "Ankara", printers: [istanbul, ankara] });
    if (!r.ok) throw new Error(r.reason);
    expect(r.parcels).toBe(2);
    expect(r.batches.reduce((s, b) => s + b.quantity, 0)).toBe(30);
    expect(r.batches[0]).toMatchObject({ printerId: "ank", quantity: 18, plates: 2, shipByDay: 2, shippingDays: 1 });
    expect(r.batches[1]).toMatchObject({ printerId: "ist", quantity: 12, plates: 1, shipByDay: 1, shippingDays: 2 });
  });

  it("tek yazıcı yetiyorsa tek koli", () => {
    const r = planOrder({ part, quantity: 30, deliveryDays: 3, buyerCity: "Ankara", printers: [istanbul, ankara, farm] });
    if (!r.ok) throw new Error(r.reason);
    expect(r.batches).toHaveLength(1);
    expect(r.batches[0]).toMatchObject({ printerId: "farm", quantity: 30, plates: 2, shipByDay: 1, shippingDays: 2 });
  });

  it("3 günden kısa süre reddedilir ve en erken mümkün süre önerilir", () => {
    const r = planOrder({ part, quantity: 30, deliveryDays: 2, buyerCity: "Ankara", printers: [istanbul, ankara] });
    expect(r).toMatchObject({ ok: false, reason: "DEADLINE_TOO_SHORT", earliestDeliveryDays: 3 });
  });

  it("kapasite yetmezse en erken teslim günü hesaplanır", () => {
    const r = planOrder({ part, quantity: 100, deliveryDays: 3, buyerCity: "Ankara", printers: [istanbul, ankara] });
    expect(r).toMatchObject({ ok: false, reason: "INSUFFICIENT_CAPACITY", capacity: 36, earliestDeliveryDays: 6 });
    const later = planOrder({ part, quantity: 100, deliveryDays: 6, buyerCity: "Ankara", printers: [istanbul, ankara] });
    expect(later.ok).toBe(true);
  });

  it("malzemeyi basan yazıcı yoksa uygun yazıcı yok", () => {
    const r = planOrder({ part: { ...part, material: "TPU" }, quantity: 5, deliveryDays: 7, printers: [istanbul, ankara] });
    expect(r).toMatchObject({ ok: false, reason: "NO_ELIGIBLE_PRINTER", earliestDeliveryDays: null });
  });

  it("dolu yazıcı (meşgul saat) kapasiteye girmez", () => {
    const busy = { ...farm, busyHoursPerMachine: 16 };
    const r = planOrder({ part, quantity: 30, deliveryDays: 3, buyerCity: "Ankara", printers: [busy, istanbul, ankara] });
    if (!r.ok) throw new Error(r.reason);
    expect(r.batches.map((b) => b.printerId)).not.toContain("farm");
  });
});

describe("planCart — çok kalemli sepet", () => {
  it("aynı yazıcıya düşen satırlar tek koli sayılır", () => {
    const r = planCart({ lines: [{ part, quantity: 10 }, { part: { ...part, x: 20, y: 20 }, quantity: 5 }], deliveryDays: 7, buyerCity: "İzmir", printers: [farm] });
    if (!r.ok) throw new Error(r.reason);
    expect(r.parcels).toBe(1);
    expect(r.batches.map((b) => b.lineIndex)).toEqual([0, 1]);
  });

  it("ilk satırın kullandığı kapasite ikinci satırın planında yük sayılır", () => {
    // tek başına her satır 18'er adetle sığar; birlikte Ankara'daki yazıcı ilk satırı alınca ikinci satır İstanbul'a kayar
    const r = planCart({ lines: [{ part, quantity: 18 }, { part, quantity: 12 }], deliveryDays: 3, buyerCity: "Ankara", printers: [istanbul, ankara] });
    if (!r.ok) throw new Error(r.reason);
    expect(r.batches[0]).toMatchObject({ lineIndex: 0, printerId: "ank", quantity: 18 });
    expect(r.batches[1]).toMatchObject({ lineIndex: 1, printerId: "ist", quantity: 12 });
    expect(r.parcels).toBe(2);
  });

  it("sepet sığmazsa hangi satırda takıldığı ve en erken gün döner", () => {
    const r = planCart({ lines: [{ part, quantity: 30 }, { part, quantity: 30 }], deliveryDays: 3, buyerCity: "Ankara", printers: [istanbul, ankara] });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.lineIndex).toBe(1);
      expect(r.earliestDeliveryDays).toBeGreaterThan(3);
      const later = planCart({ lines: [{ part, quantity: 30 }, { part, quantity: 30 }], deliveryDays: r.earliestDeliveryDays!, buyerCity: "Ankara", printers: [istanbul, ankara] });
      expect(later.ok).toBe(true);
    }
  });
});

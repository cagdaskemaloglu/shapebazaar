import { describe, it, expect } from "vitest";
import {
  volumeDiscountRate, normalizeQuantity, priceLine, calcPrintCost, MAX_QUANTITY, PLATFORM_FEE_RATE,
} from "./printPricing";
import { priceCart, type ModelPricingRow } from "./cartPricing";
import { buildCartItem, createCartStore } from "../cart";

const MODEL_ID = "11111111-1111-4111-8111-111111111111";
const model = (over: Partial<ModelPricingRow> = {}): Map<string, ModelPricingRow> =>
  new Map([[MODEL_ID, { id: MODEL_ID, title: "Vazo", base_price: 200, is_free: false, weight_grams: 50, is_published: true, ...over }]]);
const line = (over: Record<string, unknown> = {}) => ({
  modelId: MODEL_ID, material: "PLA", scale: "100%", infill: "25% (Standart)", colorName: "Siyah", colorHex: "#000000", ...over,
});

describe("adet indirimi", () => {
  it("kademeler", () => {
    expect(volumeDiscountRate(1)).toBe(0);
    expect(volumeDiscountRate(9)).toBe(0);
    expect(volumeDiscountRate(10)).toBe(0.05);
    expect(volumeDiscountRate(49)).toBe(0.05);
    expect(volumeDiscountRate(50)).toBe(0.10);
    expect(volumeDiscountRate(100)).toBe(0.15);
    expect(volumeDiscountRate(1000)).toBe(0.15);
  });

  it("normalizeQuantity: yok = 1, geçersizler reddedilir", () => {
    expect(normalizeQuantity(undefined)).toBe(1);
    expect(normalizeQuantity(null)).toBe(1);
    expect(normalizeQuantity(30)).toBe(30);
    expect(normalizeQuantity("30")).toBe(30);
    for (const bad of [0, -1, 1.5, "abc", "", NaN, Infinity, MAX_QUANTITY + 1, {}, [2]]) {
      expect(normalizeQuantity(bad)).toBeNull();
    }
  });
});

describe("priceLine", () => {
  it("1 adet: eski formülle aynı (tasarım + baskı + %10 komisyon)", () => {
    const print = calcPrintCost("PLA", 50, 1, 1); // 100 TL
    const l = priceLine(200, print, 1);
    expect(l.unitTotalK).toBe(Math.round((200 + 100) * (1 + PLATFORM_FEE_RATE) * 100)); // 330,00
    expect(l.lineTotalK).toBe(33000);
  });

  it("indirim yalnız baskı ücretine uygulanır, satır = birim × adet", () => {
    const l = priceLine(200, 100, 10); // baskı 100 → 95
    expect(l.discountRate).toBe(0.05);
    expect(l.unitDesignK).toBe(20000);
    expect(l.unitPrintK).toBe(9500);
    expect(l.unitFeeK).toBe(2950);
    expect(l.unitTotalK).toBe(32450);
    expect(l.lineTotalK).toBe(324500);
  });
});

describe("priceCart (sunucu) — adet", () => {
  it("adet göndermeyen eski istemci = 1 adet", () => {
    const r = priceCart([line()], model());
    expect(r.ok && r.items[0].quantity).toBe(1);
    expect(r.ok && r.grandTotal).toBe(330 + 150);
  });

  it("30 adet: satır toplamı, indirim, kargo tek sefer", () => {
    const r = priceCart([line({ quantity: 30 })], model());
    if (!r.ok) throw new Error(r.message);
    expect(r.items[0].quantity).toBe(30);
    expect(r.items[0].discountRate).toBe(0.05);
    expect(r.items[0].unitTotal).toBe(324.5);
    expect(r.items[0].itemTotal).toBe(9735);
    expect(r.shipping).toBe(150);
    expect(r.grandTotal).toBe(9885);
  });

  it("geçersiz adet reddedilir", () => {
    for (const q of [0, -3, 2.5, "x", MAX_QUANTITY + 1]) {
      const r = priceCart([line({ quantity: q })], model());
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe("INVALID_QUANTITY");
    }
  });

  it("istemci (buildCartItem) ve sunucu her adette aynı tutarı bulur", () => {
    for (const quantity of [1, 2, 9, 10, 37, 50, 99, 100, 1000]) {
      for (const [material, scale, infill, weight] of [["PLA", "100%", "25% (Standart)", 50], ["Reçine", "150%", "80% (Masif)", 133], ["PETG", "75%", "15% (Hafif)", null]] as const) {
        const client = buildCartItem({
          modelId: MODEL_ID, modelTitle: "Vazo", material, colorName: "Siyah", colorHex: "#000000",
          scale, infill, weightGrams: weight as number, isFree: false, basePrice: 199.9, quantity,
        });
        const server = priceCart([line({ material, scale, infill, quantity })], model({ base_price: 199.9, weight_grams: weight }));
        if (!server.ok) throw new Error(server.message);
        expect(client.itemTotal).toBeCloseTo(server.items[0].itemTotal, 6);
      }
    }
  });
});

describe("sepet store'u — setQuantity", () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };

  it("adet değişince satır fiyatı ve indirim yeniden hesaplanır; geçersiz adet yok sayılır", () => {
    const store = createCartStore(memory());
    store.getState().addItem(buildCartItem({
      modelId: MODEL_ID, modelTitle: "Vazo", material: "PLA", colorName: "Siyah", colorHex: "#000000",
      scale: "100%", infill: "25% (Standart)", weightGrams: 50, isFree: false, basePrice: 200,
    }));
    const id = store.getState().items[0].cartItemId;
    expect(store.getState().subtotal()).toBe(330);

    store.getState().setQuantity(id, 30);
    expect(store.getState().items[0].quantity).toBe(30);
    expect(store.getState().subtotal()).toBe(9735);
    expect(store.getState().grandTotal()).toBe(9885);

    store.getState().setQuantity(id, 0);
    store.getState().setQuantity(id, 2.5);
    expect(store.getState().items[0].quantity).toBe(30);
  });
});

describe("acil teslim farkı ve koli", () => {
  it("acil fark yalnız baskıya, indirimden sonra uygulanır; kargo koli sayısıyla", () => {
    const l = priceLine(200, 100, 10, 0.25); // baskı 100 → 95 → 118,75
    expect(l.unitPrintK).toBe(11875);
    expect(l.unitFeeK).toBe(Math.round((20000 + 11875) * PLATFORM_FEE_RATE));
    const r = priceCart([line({ quantity: 10 })], model(), { rushRate: 0.25, parcels: 2 });
    if (!r.ok) throw new Error(r.message);
    expect(r.items[0].printCost).toBe(118.75);
    expect(r.shipping).toBe(300);
  });
  it("acil fark 0 iken önceki fiyat aynen korunur", () => {
    expect(priceLine(200, 100, 10, 0)).toEqual(priceLine(200, 100, 10));
  });
});

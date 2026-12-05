import { describe, it, expect } from "vitest";
import { calcItemEarnings, calcOrderEarnings, splitPrinterEarnings } from "./earnings";
import { priceCart, type ModelPricingRow } from "./cartPricing";

describe("yazıcı kazancı: satış bedeli − %10 komisyon − %30 KDV", () => {
  it("ücretsiz model, 50 g PLA (satır 110 TL) → yazıcıya 66 TL", () => {
    const e = calcItemEarnings({ model_price: 0, print_cost: 100, item_total: 110, quantity: 1 });
    expect(e.printerSaleK).toBe(11000);
    expect(e.printerPlatformFeeK).toBe(1100);
    expect(e.printerTaxK).toBe(3300);
    expect(e.printerK).toBe(6600);
    expect(e.designerK).toBe(0);
  });

  it("tasarım ücreti yazıcının satış bedeline girmez; tasarımcı %90 × adet", () => {
    // adet başı: tasarım 200, satır toplamı 3 × 330 = 990 → baskı kısmı 990 − 600 = 390
    const e = calcItemEarnings({ model_price: 200, print_cost: 100, item_total: 990, quantity: 3 });
    expect(e.printerSaleK).toBe(39000);
    expect(e.printerK).toBe(23400); // %60
    expect(e.designerK).toBe(54000); // 600 × %90
  });

  it("adet yoksa 1; satır toplamı yoksa baskı ücreti + komisyondan kurulur", () => {
    const e = calcItemEarnings({ model_price: null, print_cost: 100, item_total: null, quantity: null });
    expect(e.quantity).toBe(1);
    expect(e.printerSaleK).toBe(11000);
    expect(e.printerK).toBe(6600);
  });

  it("sipariş: satırlar + kargo iadesi (kargoyu yazıcı ödüyor)", () => {
    const o = calcOrderEarnings([
      { model_price: 0, print_cost: 100, item_total: 110, quantity: 1 },
      { model_price: "200", print_cost: "100", item_total: "990", quantity: 3 },
    ], 150);
    expect(o.printerPrintK).toBe(6600 + 23400);
    expect(o.printerShippingK).toBe(15000);
    expect(o.printerTotalK).toBe(45000);
  });

  it("dağıtılan toplam, tahsil edilen tutarı hiçbir zaman aşmaz", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    for (const base of [0, 1, 49.99, 200, 5000]) {
      for (const quantity of [1, 10, 50, 100, 1000]) {
        const models = new Map<string, ModelPricingRow>([[id, { id, title: "x", base_price: base, is_free: base === 0, weight_grams: 80, is_published: true }]]);
        const r = priceCart([{ modelId: id, material: "PETG", scale: "100%", infill: "40% (Sağlam)", colorName: "Beyaz", colorHex: "#FFFFFF", quantity }], models);
        if (!r.ok) throw new Error(r.message);
        const it = r.items[0];
        const o = calcOrderEarnings([{ model_price: it.designPrice, print_cost: it.printCost, item_total: it.itemTotal, quantity: it.quantity }], r.shipping);
        const paidOut = o.printerTotalK + o.items[0].designerK;
        expect(paidOut).toBeLessThanOrEqual(Math.round(r.grandTotal * 100));
      }
    }
  });
});

describe("parti bazlı yazıcı kazancı", () => {
  const items = [
    { id: "a", model_price: 0, print_cost: 100, item_total: 3300, quantity: 30 },  // yazıcı payı 1980,00
    { id: "b", model_price: 0, print_cost: 10, item_total: 110.01, quantity: 7 },
  ];

  it("standart sipariş (tek iş, satırsız) = tek yazıcılı hesap", () => {
    const [j] = splitPrinterEarnings(items, [{ printerId: "p", orderItemId: null, quantity: null }], 150);
    const o = calcOrderEarnings(items, 150);
    expect(j.printK).toBe(o.printerPrintK);
    expect(j.shippingK).toBe(15000);
  });

  it("satır partilere adet oranında bölünür, artık son partiye; kargo koli başına", () => {
    const jobs = [
      { printerId: "ank", orderItemId: "a", quantity: 18 },
      { printerId: "ist", orderItemId: "a", quantity: 12 },
      { printerId: "ist", orderItemId: "b", quantity: 7 },
    ];
    const r = splitPrinterEarnings(items, jobs, 300);
    expect(r[0].printK).toBe(Math.floor(198000 * 18 / 30));
    expect(r[0].printK + r[1].printK).toBe(198000);
    const total = r.reduce((s, x) => s + x.printK, 0);
    expect(total).toBe(calcOrderEarnings(items, 0).printerPrintK);
    expect(r.reduce((s, x) => s + x.shippingK, 0)).toBe(30000);
  });

  it("tek kuruşluk artık kaybolmaz", () => {
    const odd = [{ id: "x", model_price: 0, print_cost: 0, item_total: 0.07, quantity: 3 }];
    const r = splitPrinterEarnings(odd, [1, 1, 1].map((q, i) => ({ printerId: `p${i}`, orderItemId: "x", quantity: q })), 0.05);
    expect(r.reduce((s, x) => s + x.printK, 0)).toBe(calcItemEarnings(odd[0]).printerK);
    expect(r.reduce((s, x) => s + x.shippingK, 0)).toBe(5);
  });
});

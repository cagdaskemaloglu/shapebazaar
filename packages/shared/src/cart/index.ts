import { create } from "zustand";
import { persist, createJSONStorage, type StateStorage } from "zustand/middleware";
import {
  calcPrintCost,
  SCALE_FACTOR,
  INFILL_FACTOR,
  resolveWeightGrams,
  SHIPPING_COST_TL,
} from "../pricing/printPricing";
import { priceLine, normalizeQuantity } from "../pricing/bulkPricing";

export interface CartItem {
  cartItemId: string;
  modelId: string;
  modelTitle: string;
  thumbnailUrl?: string;
  material: string;
  colorName: string;
  colorHex: string;
  scale: string;
  infill: string;
  weightGrams: number;
  designPrice: number; // BİRİM tasarım ücreti (toptan indirimi uygulanmamış tam ücret)
  printCost: number;   // BİRİM baskı ücreti
  /**
   * Adet (1–10000). Eski sürümlerin kaydettiği sepetlerde bu alan yoktur → `cartItemQuantity` ile oku.
   * Toptan indirimi `itemTotal` içine işlenir (bkz. pricing/bulkPricing.ts).
   */
  quantity?: number;
  itemTotal: number; // SATIR toplamı: tasarım(kademeli) + baskı + komisyon, adet dahil (kargo hariç)
}

/** Sepet kaleminin adedi; adet alanı olmayan eski kayıtlar 1 sayılır. */
export const cartItemQuantity = (i: Pick<CartItem, "quantity">): number => i.quantity ?? 1;

export interface CartAddress {
  name: string; phone: string;
  city: string; district: string; line1: string;
}

export interface CartStore {
  items: CartItem[];
  address: CartAddress;
  addItem:    (item: Omit<CartItem, "cartItemId">) => void;
  removeItem: (cartItemId: string) => void;
  /** Adedi değiştirir ve satır toplamını yeniden hesaplar. Geçersiz adet (tamsayı değil / aralık dışı) yok sayılır. */
  setQuantity: (cartItemId: string, quantity: number, max?: number) => void;
  clearCart:  () => void;
  setAddress: (addr: CartAddress) => void;

  subtotal:   () => number; // tüm itemTotal'ların toplamı
  shipping:   () => number; // sabit kargo
  grandTotal: () => number; // subtotal + shipping
}

/**
 * Sepet store'unu oluşturur. `storage` verilmezse zustand'ın varsayılan
 * davranışı (web'de `localStorage`, Next.js SSR ile uyumlu lazy-access)
 * korunur — web'in mevcut davranışını bozmamak için bilerek opsiyonel.
 * Mobile'da `AsyncStorage` verilerek çağrılmalı.
 */
export function createCartStore(storage?: StateStorage) {
  return create<CartStore>()(
    persist(
      (set, get) => ({
        items: [],
        address: { name: "", phone: "", city: "", district: "", line1: "" },

        addItem: (item) => {
          const cartItemId = `${item.modelId}-${Date.now()}`;
          set((s) => ({ items: [...s.items, { ...item, cartItemId }] }));
        },

        removeItem: (cartItemId) =>
          set((s) => ({ items: s.items.filter((i) => i.cartItemId !== cartItemId) })),

        setQuantity: (cartItemId, quantity, max) => {
          const q = normalizeQuantity(quantity, max);
          if (q === null) return;
          set((s) => ({
            items: s.items.map((i) =>
              i.cartItemId === cartItemId
                ? { ...i, quantity: q, itemTotal: priceLine(i.designPrice, i.printCost, q).itemTotal }
                : i
            ),
          }));
        },

        clearCart: () => set({ items: [] }),

        setAddress: (addr) => set({ address: addr }),

        subtotal: () => get().items.reduce((sum, i) => sum + i.itemTotal, 0),

        shipping: () => (get().items.length > 0 ? SHIPPING_COST_TL : 0),

        grandTotal: () => get().subtotal() + get().shipping(),
      }),
      {
        name: "shapebazaar-cart",
        ...(storage ? { storage: createJSONStorage(() => storage) } : {}),
      }
    )
  );
}

/** Sepete eklenecek item verisini hesaplar */
export function buildCartItem(params: {
  modelId: string;
  modelTitle: string;
  thumbnailUrl?: string;
  material: string;
  colorName: string;
  colorHex: string;
  scale: string;
  infill: string;
  weightGrams: number;
  isFree: boolean;
  basePrice: number;
  /** Adet (varsayılan 1). Sunucu yine de yeniden doğrular. */
  quantity?: number;
}): Omit<CartItem, "cartItemId"> {
  const designPrice = params.isFree ? 0 : params.basePrice;
  // Web `?? 50`, mobil `?? 0` veriyordu: aynı model iki uygulamada farklı fiyatlanıyordu. Kural artık burada.
  const weightGrams = resolveWeightGrams(params.weightGrams);
  const printCost   = calcPrintCost(
    params.material,
    weightGrams,
    SCALE_FACTOR[params.scale]   ?? 1,
    INFILL_FACTOR[params.infill] ?? 1,
  );
  const quantity = normalizeQuantity(params.quantity) ?? 1;
  // Sunucu (`priceCart`) ile aynı kuruş hesabı: istemci/sunucu toplamı birebir tutar, PRICE_CHANGED yanlış tetiklenmez
  const line = priceLine(designPrice, printCost, quantity);
  return {
    modelId:      params.modelId,
    modelTitle:   params.modelTitle,
    thumbnailUrl: params.thumbnailUrl,
    material:     params.material,
    colorName:    params.colorName,
    colorHex:     params.colorHex,
    scale:        params.scale,
    infill:       params.infill,
    weightGrams,
    designPrice,
    printCost,
    quantity,
    itemTotal: line.itemTotal,
  };
}

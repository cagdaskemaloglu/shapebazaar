import AsyncStorage from "@react-native-async-storage/async-storage";
import { createCartStore, buildCartItem, cartItemQuantity, type CartItem } from "@shapebazaar/shared";

export type { CartItem };
export { buildCartItem };

export const useCartStore = createCartStore(AsyncStorage);

/** Sunucuya giden sepet satırları (web `CartDrawer.cartPayload` ile aynı alanlar; fiyatı sunucu hesaplar). */
export function cartPayload(items: CartItem[]) {
  return items.map((i) => ({
    modelId: i.modelId,
    modelTitle: i.modelTitle,
    material: i.material,
    colorName: i.colorName,
    colorHex: i.colorHex,
    scale: i.scale,
    infill: i.infill,
    quantity: cartItemQuantity(i),
  }));
}

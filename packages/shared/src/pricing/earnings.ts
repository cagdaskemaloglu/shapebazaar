/**
 * KAZANÇ DAĞITIMI (teslim onayında cüzdanlara yazılan tutarlar)
 * ─────────────────────────────────────────────────────────────
 * Oranları değiştirmek için SADECE bu dosyayı düzenleyin. Sunucu (`/api/orders/confirm-delivery`) bu
 * fonksiyonları kullanır; saf fonksiyonlar, kuruş (tamsayı) üzerinden → birim testle doğrulanır.
 *
 * Karar (DECISIONS.md, Aralık 2026):
 *  - Yazıcının "satış bedeli" = satırın BASKI kısmı = satır toplamı − tasarım ücreti × adet
 *    (yani indirimli baskı ücreti + bu kısma düşen komisyon; tasarım ücreti ve kargo HARİÇ).
 *  - Bu bedelden %10 platform komisyonu ve %30 KDV/vergi payı düşülür, kalan (%60) yazıcıya yazılır.
 *  - Tasarımcı: adet başına tasarım ücretinin %90'ı × adet (eskisi gibi).
 *  - Kargo: alıcıdan alınan kargo ücreti, kargoyu gönderen yazıcıya AYRICA, kesintisiz iade edilir
 *    (kargo bedelini yazıcı ödüyor).
 *  Eski formül `orders.total_amount × %15` idi: kargo ve tasarım ücreti dahil toplam üzerinden alındığı için
 *  yazıcı çoğu siparişte maliyetini bile karşılayamıyordu.
 */

/** Yazıcının satış bedelinden düşülen platform komisyonu */
export const PRINTER_PLATFORM_FEE_RATE = 0.10;
/** Yazıcının satış bedelinden düşülen KDV/vergi payı */
export const PRINTER_TAX_DEDUCTION_RATE = 0.30;
/** Tasarımcıya kalan oran (tasarım ücreti üzerinden) */
export const DESIGNER_EARNING_RATE = 0.90;

/** `order_items` satırından kazanç için gereken alanlar (veritabanı değerleri; null olabilir) */
export interface EarningItemInput {
  model_price: number | string | null;  // adet başına tasarım ücreti
  print_cost: number | string | null;   // adet başına (indirimli) baskı ücreti — yalnız eski kayıtlarda yedek
  item_total: number | string | null;   // satır toplamı
  quantity?: number | string | null;    // adet yoksa 1 (013 öncesi satırlar)
}

export interface ItemEarnings {
  quantity: number;
  /** yazıcının satış bedeli (satırın baskı kısmı) */
  printerSaleK: number;
  printerPlatformFeeK: number;
  printerTaxK: number;
  printerK: number;
  designerK: number;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const kurus = (tl: number) => Math.round(tl * 100);

export function calcItemEarnings(item: EarningItemInput, feeRate = PRINTER_PLATFORM_FEE_RATE): ItemEarnings {
  const q = Number(item.quantity);
  const quantity = Number.isInteger(q) && q > 0 ? q : 1;

  const designLineK = kurus(num(item.model_price)) * quantity;
  const totalK = kurus(num(item.item_total));
  // Satır toplamı yoksa (çok eski kayıt) baskı ücreti + komisyonu ile yeniden kur
  const printerSaleK = totalK > 0
    ? Math.max(0, totalK - designLineK)
    : Math.round(kurus(num(item.print_cost)) * (1 + feeRate)) * quantity;

  const printerPlatformFeeK = Math.round(printerSaleK * PRINTER_PLATFORM_FEE_RATE);
  const printerTaxK = Math.round(printerSaleK * PRINTER_TAX_DEDUCTION_RATE);
  const printerK = Math.max(0, printerSaleK - printerPlatformFeeK - printerTaxK);
  const designerK = Math.round(designLineK * DESIGNER_EARNING_RATE);

  return { quantity, printerSaleK, printerPlatformFeeK, printerTaxK, printerK, designerK };
}

export interface OrderEarnings {
  items: ItemEarnings[];
  /** yazıcının baskı kazancı (kargo hariç), kuruş */
  printerPrintK: number;
  /** yazıcıya iade edilen kargo ücreti, kuruş */
  printerShippingK: number;
  printerTotalK: number;
}

/** Siparişin (tek yazıcılı) yazıcı kazancı: satır kazançları + kargo iadesi. */
export function calcOrderEarnings(items: EarningItemInput[], shippingCost: number | string | null): OrderEarnings {
  const perItem = items.map((i) => calcItemEarnings(i));
  const printerPrintK = perItem.reduce((s, e) => s + e.printerK, 0);
  const printerShippingK = kurus(num(shippingCost));
  return { items: perItem, printerPrintK, printerShippingK, printerTotalK: printerPrintK + printerShippingK };
}

/* ── Parti (çok yazıcılı) sipariş ────────────────────────────── */

export interface EarningJobInput {
  printerId: string;
  /** partinin satırı; null = siparişin tamamı (standart sipariş, tek iş) */
  orderItemId: string | null;
  /** partideki adet; null = satırın tamamı */
  quantity: number | null;
}

export interface JobEarnings { printerId: string; printK: number; shippingK: number }

/**
 * Yazıcı kazancını partilere böler: satırın yazıcı payı (calcItemEarnings) parti adedi oranında paylaştırılır
 * (yuvarlama artığı satırın son partisine); kargo ücreti koliler (partiler) arasında eşit bölünür.
 * Toplam her zaman tek yazıcılı hesapla (calcOrderEarnings) aynıdır.
 */
export function splitPrinterEarnings(
  items: (EarningItemInput & { id: string })[],
  jobs: EarningJobInput[],
  shippingCost: number | string | null,
): JobEarnings[] {
  const perItem = new Map(items.map((i) => [i.id, calcItemEarnings(i)]));
  const allK = [...perItem.values()].reduce((s, e) => s + e.printerK, 0);
  const given = new Map<string, number>(); // satır → dağıtılan
  const lastJobOf = new Map<string, number>();
  jobs.forEach((j, idx) => { if (j.orderItemId) lastJobOf.set(j.orderItemId, idx); });

  const shippingK = kurus(num(shippingCost));
  const n = Math.max(1, jobs.length);
  const shipEach = Math.floor(shippingK / n);

  return jobs.map((j, idx) => {
    let printK: number;
    if (!j.orderItemId) printK = allK;
    else {
      const e = perItem.get(j.orderItemId);
      if (!e) printK = 0;
      else if (lastJobOf.get(j.orderItemId) === idx) printK = e.printerK - (given.get(j.orderItemId) ?? 0);
      else {
        const q = j.quantity && j.quantity > 0 ? Math.min(j.quantity, e.quantity) : e.quantity;
        printK = Math.floor((e.printerK * q) / e.quantity);
      }
      if (e) given.set(j.orderItemId, (given.get(j.orderItemId) ?? 0) + printK);
    }
    const ship = shipEach + (idx === 0 ? shippingK - shipEach * n : 0);
    return { printerId: j.printerId, printK, shippingK: ship };
  });
}

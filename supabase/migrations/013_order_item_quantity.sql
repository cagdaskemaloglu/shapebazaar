-- ============================================================
-- 013 — order_items: ADET (toplu sipariş temeli)
-- ============================================================
-- SORUN: Sepet ve sipariş kalemlerinde adet yoktu; her kalem 1 adet sayılıyordu. Toplu sipariş
-- (ör. 30 adet) ancak aynı ürünü 30 kez sepete ekleyerek verilebilirdi.
--
-- ÇÖZÜM:
--   * `order_items.quantity` (varsayılan 1, 1..1000) — eski satırlar 1 adet kalır.
--   * `order_items.discount_rate` — satıra uygulanan adet indirimi (yalnız baskı ücretine; bilgi amaçlı).
--   Anlamlar (kod: packages/shared/src/pricing): `model_price` ve `print_cost` ADET BAŞINA (print_cost indirimli),
--   `item_total` SATIR toplamıdır (= birim toplam × adet). Kazanç dağıtımı (`confirm-delivery`) adedi kullanır.
--
-- YETKİ: order_items'a kullanıcı yazamaz (011); yeni kolonlar yalnız service-role ile yazılır. SELECT tablo
-- düzeyinde açık olduğundan (RLS: alıcı kendi siparişini, tasarımcı kendi modelini görür) ek GRANT gerekmez.
--
-- DEPLOY SIRASI: ÖNCE BU MİGRATION, SONRA KOD. Yeni `payment/init` `quantity`/`discount_rate` yazar; kolonlar
-- yoksa sipariş kalemleri yazılamaz ve ödeme başlatılamaz. Migration tek başına zararsızdır (varsayılan 1).
-- İdempotent: iki kez çalıştırılabilir.

ALTER TABLE order_items ADD COLUMN IF NOT EXISTS quantity      INTEGER      NOT NULL DEFAULT 1;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS discount_rate NUMERIC(5,4) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_items_quantity_range') THEN
    ALTER TABLE order_items ADD CONSTRAINT order_items_quantity_range CHECK (quantity BETWEEN 1 AND 1000);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_items_discount_rate_range') THEN
    ALTER TABLE order_items ADD CONSTRAINT order_items_discount_rate_range CHECK (discount_rate >= 0 AND discount_rate < 1);
  END IF;
END $$;

-- Kontrol: SELECT quantity, count(*) FROM order_items GROUP BY 1;  (eski satırların hepsi 1 olmalı)

-- ============================================================
-- 023 — Siparişte mesafeli satış onayı kaydı
-- ============================================================
-- Mesafeli Sözleşmeler Yönetmeliği: tüketici ön bilgilendirmeyi okuyup onaylamadan sözleşme kurulmaz;
-- satıcı bunu ispatlayabilmeli. `payment/init` sepetteki onayı (sürümüyle) doğrular ve siparişe yazar:
--   legal_version      — onaylanan metnin sürümü (`packages/shared/src/legal.ts` DISTANCE_SALES_VERSION)
--   legal_accepted_at  — onay zamanı (SUNUCU saati)
-- `orders` yazmaları zaten yalnız service-role (altın kural 2); istemci bu kolonları yazamaz.
-- Eski siparişlerde ikisi de NULL. Yasal saklama gereği PII temizliğinde SİLİNMEZ.
-- DEPLOY SIRASI: ÖNCE bu migration, SONRA kod (yeni payment/init bu kolonlara yazar). İdempotent.

ALTER TABLE orders ADD COLUMN IF NOT EXISTS legal_version TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS legal_accepted_at TIMESTAMPTZ;

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_legal_check;
ALTER TABLE orders ADD CONSTRAINT orders_legal_check CHECK (
  (legal_version IS NULL AND legal_accepted_at IS NULL)
  OR (legal_version IS NOT NULL AND legal_accepted_at IS NOT NULL AND length(legal_version) BETWEEN 1 AND 40)
);

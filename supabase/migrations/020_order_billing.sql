-- 020: Kurumsal fatura bilgisi (ünvan, VKN/TCKN, vergi dairesi). İdempotent.
-- Yalnız sunucu yazar (/api/payment/init, service-role; `orders` kullanıcıya yazılamaz — 007/010).
-- NOT: Fatura bilgisi yasal saklama gereği `scrub-order-pii` cron'unda SİLİNMEZ (yalnız teslimat adresi/telefon silinir).
-- Deploy sırası: ÖNCE bu migration, SONRA kod (kod bu kolonlara yazar).

ALTER TABLE orders ADD COLUMN IF NOT EXISTS billing_type       TEXT NOT NULL DEFAULT 'individual';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS billing_company    TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS billing_tax_id     TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS billing_tax_office TEXT;

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_billing_check;
ALTER TABLE orders ADD CONSTRAINT orders_billing_check CHECK (
  (billing_type = 'individual' AND billing_company IS NULL AND billing_tax_id IS NULL AND billing_tax_office IS NULL)
  OR (billing_type = 'corporate'
      AND billing_company IS NOT NULL AND length(billing_company) BETWEEN 2 AND 200
      AND billing_tax_id IS NOT NULL AND billing_tax_id ~ '^([0-9]{10}|[1-9][0-9]{10})$'
      AND billing_tax_office IS NOT NULL AND length(billing_tax_office) BETWEEN 2 AND 100)
);

-- Kontrol:
--   SELECT billing_type, count(*) FROM orders GROUP BY 1;

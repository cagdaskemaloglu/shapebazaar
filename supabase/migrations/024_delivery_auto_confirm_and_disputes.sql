-- ============================================================
-- 024 — Otomatik teslim onayı + "Sorun bildir" (anlaşmazlık kuyruğu)
-- ============================================================
-- Sorun: alıcı "Teslim Aldım"a basmazsa sipariş sonsuza dek 'shipped' kalır; yazıcı ve tasarımcı kazancını
-- hiç alamaz. Alıcının da sorunu bildirebileceği bir yol yoktu (yalnız e-posta).
-- Çözüm:
--   • orders.shipped_at / delivered_at — durum 'shipped' / 'delivered' olduğunda tetikleyici doldurur
--     (kod değişmeden; eski 'shipped' siparişler için print_jobs.shipped_at'ten geri doldurulur).
--   • orders.delivery_confirmed_by — 'buyer' (Teslim Aldım) ya da 'auto' (cron, kargodan 7 gün sonra).
--   • order_disputes — alıcının fotoğraflı sorun bildirimi. AÇIK bildirim varken otomatik onay YAPILMAZ.
--     Yazma yalnız sunucuda (service-role); alıcı yalnız kendi bildirimlerini okuyabilir.
--   • dispute-photos bucket'ı (özel): yükleme yalnız sunucu, admin imzalı adresle görür.
-- DEPLOY SIRASI: ÖNCE bu migration, SONRA kod (yeni route'lar bu tablo/kolonları kullanır). İdempotent.

-- 1) Zaman damgaları
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_confirmed_by TEXT;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_delivery_confirmed_by_check;
ALTER TABLE orders ADD CONSTRAINT orders_delivery_confirmed_by_check
  CHECK (delivery_confirmed_by IS NULL OR delivery_confirmed_by IN ('buyer', 'auto'));

CREATE OR REPLACE FUNCTION stamp_order_status_times()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'shipped' AND NEW.shipped_at IS NULL
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'shipped') THEN
    NEW.shipped_at := now();
  END IF;
  IF NEW.status = 'delivered' AND NEW.delivered_at IS NULL
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'delivered') THEN
    NEW.delivered_at := now();
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_stamp_order_status_times ON orders;
CREATE TRIGGER trg_stamp_order_status_times
  BEFORE INSERT OR UPDATE OF status ON orders
  FOR EACH ROW EXECUTE FUNCTION stamp_order_status_times();

-- Geri doldurma: kargodaki siparişler için en son kargolanan işin zamanı (yoksa son güncelleme)
UPDATE orders o
   SET shipped_at = coalesce(
         (SELECT max(j.shipped_at) FROM print_jobs j WHERE j.order_id = o.id),
         o.updated_at, o.created_at)
 WHERE o.status IN ('shipped', 'delivered') AND o.shipped_at IS NULL;

CREATE INDEX IF NOT EXISTS orders_shipped_awaiting_idx ON orders(shipped_at) WHERE status = 'shipped';

-- 2) Sorun bildirimleri
CREATE TABLE IF NOT EXISTS order_disputes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  buyer_id     UUID NOT NULL,
  reason       TEXT NOT NULL CHECK (reason IN ('damaged', 'wrong_item', 'quality', 'not_received', 'other')),
  description  TEXT NOT NULL CHECK (length(btrim(description)) BETWEEN 10 AND 2000),
  photo_paths  TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(photo_paths) <= 4),
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'rejected')),
  admin_note   TEXT CHECK (admin_note IS NULL OR length(admin_note) <= 2000),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at  TIMESTAMPTZ,
  resolved_by  UUID,
  CHECK ((status = 'open') = (resolved_at IS NULL))
);
-- Sipariş başına tek AÇIK bildirim (eşzamanlı iki gönderimde ikincisi 23505 alır)
CREATE UNIQUE INDEX IF NOT EXISTS order_disputes_one_open
  ON order_disputes(order_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS order_disputes_status_idx ON order_disputes(status, created_at);

ALTER TABLE order_disputes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON order_disputes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON order_disputes TO authenticated;
GRANT ALL ON order_disputes TO service_role;
DROP POLICY IF EXISTS "order_disputes_buyer_read" ON order_disputes;
CREATE POLICY "order_disputes_buyer_read" ON order_disputes
  FOR SELECT TO authenticated USING (buyer_id = auth.uid());

-- 3) Fotoğraflar: özel bucket, yalnız service-role yazar/okur (politika yok)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('dispute-photos', 'dispute-photos', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

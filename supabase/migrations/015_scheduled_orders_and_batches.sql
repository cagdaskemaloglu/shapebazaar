-- ============================================================
-- 015 — Teslim tarihli (toplu) sipariş + siparişin yazıcılara PARTİLER hâlinde bölünmesi
-- ============================================================
-- SORUN: 1 sipariş = 1 yazıcı işi (`print_jobs.order_id` UNIQUE). Toplu sipariş kapasiteye göre birden çok
--   yazıcıya bölünemiyordu; siparişte teslim süresi de yoktu.
-- ÇÖZÜM:
--   * orders: `order_type` ('standard' | 'scheduled'), `delivery_days`, `due_at`, `rush_rate`, `parcels`,
--     `plan` (ödeme anındaki plan özeti; yazıcı kimlikleri yalnız sunucuda kullanılır, alıcıya gösterilmez).
--   * print_jobs: bir siparişin birden çok işi olabilir → UNIQUE(order_id, batch_no). Standart sipariş tek iş,
--     batch_no = 0 (eski satırlar da 0). Parti: `order_item_id` + `quantity` + `plates`.
--   * Yeni durum 'offered': parti planlanan yazıcıya teklif edilir (`offered_to`, `offer_expires_at`); kabul
--     edince 'claimed' olur, reddedilir/süresi dolarsa başka yazıcıya teklif edilir (`declined_by`) ya da havuza
--     ('available') düşer. Kabul/ret yalnız sunucu API'siyle (service-role).
--   * Kargo parti başına: `tracking_number`, `cargo_company`, `shipped_at`, `ship_by` (en geç kargo zamanı).
--
-- YETKİ: Yazıcının tarayıcıdan güncelleyebildiği kolonlar değişmez (008: status, printer_id, claimed_at,
--   deadline); YENİ tetikleyici durum geçişlerini available→claimed ve claimed→printing ile sınırlar (§3). RLS politikası 'available' ve kendi işlerini gösterir → 'offered' işler başka yazıcıya görünmez;
--   teklifler sunucu API'sinden (service-role) listelenir. Yazıcı RLS ile 'offered' bir işi kendine
--   ÇEKEMEZ: politika yalnız status='available' veya printer_id=kendisi olan satırı günceller.
--
-- DEPLOY SIRASI: ÖNCE BU MİGRATION, HEMEN ARDINDAN KOD. Ödeme bildirimi artık `onConflict: order_id,batch_no`
--   kullanır. Migration ile deploy arasında gelen bir bildirimde ESKİ kod `onConflict: order_id` hata verir
--   → callback 500 döner, PayTR bildirimi yeniden dener (sipariş kaybolmaz; deploy sonrası işlenir).
-- İdempotent: iki kez çalıştırılabilir.

-- ---------- 1) orders ----------
ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_type    TEXT NOT NULL DEFAULT 'standard';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_days INTEGER;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS due_at        TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS rush_rate     NUMERIC(5,4) NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS parcels       INTEGER NOT NULL DEFAULT 1;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS plan          JSONB;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_order_type_check2') THEN
    ALTER TABLE orders ADD CONSTRAINT orders_order_type_check2 CHECK (
      order_type IN ('standard', 'scheduled')
      AND (delivery_days IS NULL OR delivery_days BETWEEN 1 AND 60)
      AND parcels BETWEEN 1 AND 100
      AND rush_rate >= 0 AND rush_rate < 1
    );
  END IF;
END $$;

-- ---------- 2) print_jobs: partiler ----------
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS batch_no         INTEGER NOT NULL DEFAULT 0;
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS order_item_id    UUID REFERENCES order_items(id) ON DELETE SET NULL;
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS quantity         INTEGER;
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS plates           INTEGER;
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS offered_to       UUID REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS offer_expires_at TIMESTAMPTZ;
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS declined_by      UUID[] NOT NULL DEFAULT '{}';
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS ship_by          TIMESTAMPTZ;
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS tracking_number  TEXT;
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS cargo_company    TEXT;
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS shipped_at       TIMESTAMPTZ;

-- order_id üzerindeki TEK kolonlu UNIQUE kısıt/indeksleri kaldır (adı canlıda farklı olabilir → katalogdan bul)
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT c.conname
      FROM pg_constraint c
     WHERE c.conrelid = 'print_jobs'::regclass AND c.contype = 'u'
       AND c.conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'print_jobs'::regclass AND attname = 'order_id')]::int2[]
  LOOP
    EXECUTE format('ALTER TABLE print_jobs DROP CONSTRAINT %I', r.conname);
  END LOOP;
  FOR r IN
    SELECT i.indexrelid::regclass::text AS idx
      FROM pg_index i
     WHERE i.indrelid = 'print_jobs'::regclass AND i.indisunique AND NOT i.indisprimary
       AND i.indkey::int2[] = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'print_jobs'::regclass AND attname = 'order_id')]::int2[]
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS %s', r.idx);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS print_jobs_order_batch_key ON print_jobs(order_id, batch_no);
CREATE INDEX IF NOT EXISTS idx_print_jobs_order   ON print_jobs(order_id);
CREATE INDEX IF NOT EXISTS idx_print_jobs_offered ON print_jobs(offered_to, offer_expires_at) WHERE status = 'offered';

-- status: 'offered' eklenir (eski CHECK'in adı canlıda farklı olabilir → status'a dokunan CHECK'leri yeniden kur)
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'print_jobs'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%status%' AND conname <> 'print_jobs_status_check2'
  LOOP
    EXECUTE format('ALTER TABLE print_jobs DROP CONSTRAINT %I', r.conname);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'print_jobs_status_check2') THEN
    ALTER TABLE print_jobs ADD CONSTRAINT print_jobs_status_check2
      CHECK (status IN ('offered', 'available', 'claimed', 'printing', 'done', 'failed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'print_jobs_batch_check') THEN
    ALTER TABLE print_jobs ADD CONSTRAINT print_jobs_batch_check
      CHECK (batch_no >= 0 AND (quantity IS NULL OR quantity BETWEEN 1 AND 1000) AND (plates IS NULL OR plates >= 0));
  END IF;
END $$;

-- ---------- 3) Yazıcının tarayıcıdan yapabileceği durum geçişleri ----------
-- 008 kolon yetkisi yazıcıya kendi işinde `status` güncelleme izni verir. Toplu siparişte bu bir açık olur:
-- yazıcı PostgREST'e doğrudan istek atıp kendi partisini 'done' yapsa (kargo/fotoğraf olmadan), diğer
-- partiler kargolanınca sipariş 'shipped' olur ve teslim onayında kazanç alırdı. Tarayıcıdan YALNIZ:
--   available → claimed (kendini atayarak) ve claimed → printing. Kargo ('done'), teklif ('offered'),
--   iptal ve havuza geri bırakma yalnız sunucu (service-role) yoluyla.
CREATE OR REPLACE FUNCTION protect_print_job_transitions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
         (OLD.status = 'available' AND NEW.status = 'claimed' AND NEW.printer_id = auth.uid())
      OR (OLD.status = 'claimed'   AND NEW.status = 'printing' AND OLD.printer_id = auth.uid())
    ) THEN
      RAISE EXCEPTION 'print_jobs: % -> % geçişi yalnız sunucu üzerinden yapılabilir', OLD.status, NEW.status
        USING ERRCODE = '42501';
    END IF;
  END IF;
  -- Teklif edilmiş parti tarayıcıdan hiç değiştirilemez (kabul/ret sunucu API'si)
  IF current_user IN ('anon', 'authenticated') AND OLD.status = 'offered' THEN
    RAISE EXCEPTION 'print_jobs: teklif yalnız sunucu üzerinden kabul/ret edilir' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_protect_print_job_transitions ON print_jobs;
CREATE TRIGGER trg_protect_print_job_transitions
  BEFORE UPDATE ON print_jobs FOR EACH ROW EXECUTE FUNCTION protect_print_job_transitions();

-- Kontrol:
--   SELECT order_id, count(*) FROM print_jobs GROUP BY 1 HAVING count(*) > 1;   -- toplu siparişlerde >1
--   SELECT status, count(*) FROM print_jobs GROUP BY 1;

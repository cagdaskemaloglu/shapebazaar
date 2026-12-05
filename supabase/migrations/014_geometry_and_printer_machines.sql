-- ============================================================
-- 014 — Model geometrisi (dosyadan) + yazıcı makine profili (toplu sipariş planlaması)
-- ============================================================
-- SORUN 1: Ağırlık ve ölçü tasarımcının ELLE, isteğe bağlı girdiği değerlerdi. Fiyat ağırlıktan hesaplanıyor;
--   tasarımcı düşük ağırlık yazarak baskıyı ucuzlatabiliyor (yazıcı zarar eder), ölçü olmadan da tablaya kaç
--   adet sığdığı hesaplanamıyor.
-- ÇÖZÜM 1: Sunucu dosyayı depodan kendisi okuyup (`POST /api/models/geometry`, service-role) sınır kutusu,
--   hacim ve tahmini ağırlığı yazar (`bbox_*_mm`, `volume_cm3`, `est_weight_grams`). Kullanıcı bu kolonları
--   yazamaz (tetikleyici). Tahmin varken `weight_grams` tahminin 0,6–2 katına sıkıştırılır; boşsa tahmin
--   yazılır (istemciler `weight_grams` okumaya devam eder → fiyat her yerde aynı kalır).
--
-- SORUN 2: Yazıcı ortağının makine bilgisi yoktu → kapasite/teslim süresi planlanamıyordu.
-- ÇÖZÜM 2: `printer_machines` — yazıcı kendi makinelerini (tabla ölçüsü, adet, malzemeler, günlük çalışma
--   saati) girer. Kendi satırlarını yazabilir (para/yetki içermez; aralıklar CHECK ile sınırlı).
--   `verified` yalnız admin/service-role tarafından değiştirilir.
--
-- DEPLOY SIRASI: ÖNCE BU MİGRATION, SONRA KOD (geometri API'si, yükleme sayfası, yazıcı paneli, teklif API'si
--   yeni kolonları/tabloyu kullanır). Migration tek başına zararsızdır: mevcut modellerde geometri boş kalır,
--   tetikleyici yalnızca tahmin varken ağırlığı sınırlar. Mevcut modeller için admin panelden (ya da
--   `POST /api/models/geometry {"backfill": true}`) geometri hesaplatılmalıdır.
-- İdempotent: iki kez çalıştırılabilir.

-- ---------- 1) models: geometri kolonları ----------
-- dimension_* canlıda panelden eklenmişti, migration'larda yoktu → garantiye al
ALTER TABLE models ADD COLUMN IF NOT EXISTS dimension_x          NUMERIC;
ALTER TABLE models ADD COLUMN IF NOT EXISTS dimension_y          NUMERIC;
ALTER TABLE models ADD COLUMN IF NOT EXISTS dimension_z          NUMERIC;
ALTER TABLE models ADD COLUMN IF NOT EXISTS weight_grams         NUMERIC;
ALTER TABLE models ADD COLUMN IF NOT EXISTS bbox_x_mm            NUMERIC;
ALTER TABLE models ADD COLUMN IF NOT EXISTS bbox_y_mm            NUMERIC;
ALTER TABLE models ADD COLUMN IF NOT EXISTS bbox_z_mm            NUMERIC;
ALTER TABLE models ADD COLUMN IF NOT EXISTS volume_cm3           NUMERIC;
ALTER TABLE models ADD COLUMN IF NOT EXISTS est_weight_grams     NUMERIC;
ALTER TABLE models ADD COLUMN IF NOT EXISTS geometry_status      TEXT;      -- NULL = hesaplanmadı, 'ok', 'failed'
ALTER TABLE models ADD COLUMN IF NOT EXISTS geometry_error       TEXT;
ALTER TABLE models ADD COLUMN IF NOT EXISTS geometry_computed_at TIMESTAMPTZ;

-- ---------- 2) models koruma tetikleyicisi (010'un genişletilmiş hâli) ----------
CREATE OR REPLACE FUNCTION protect_model_columns() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE keep JSONB;
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      -- Yeni model her zaman "onay bekliyor" doğar; sayaç/puan/vitrin başlangıç değerinde; geometri sunucudan gelir
      NEW := jsonb_populate_record(NEW, jsonb_build_object(
        'is_published', FALSE, 'is_featured', FALSE,
        'print_count', 0, 'view_count', 0, 'avg_rating', 0, 'rating_count', 0,
        'showcase_photo_id', NULL::text, 'showcase_photo_path', NULL::text, 'showcase_thumb_path', NULL::text,
        'bbox_x_mm', NULL::numeric, 'bbox_y_mm', NULL::numeric, 'bbox_z_mm', NULL::numeric,
        'volume_cm3', NULL::numeric, 'est_weight_grams', NULL::numeric,
        'geometry_status', NULL::text, 'geometry_error', NULL::text, 'geometry_computed_at', NULL::text
      ));
    ELSE
      SELECT coalesce(jsonb_object_agg(k, v), '{}'::jsonb) INTO keep
        FROM jsonb_each(to_jsonb(OLD)) AS t(k, v)
       WHERE k = ANY (ARRAY['is_featured', 'print_count', 'view_count', 'avg_rating', 'rating_count',
                            'showcase_photo_id', 'showcase_photo_path', 'showcase_thumb_path', 'designer_id',
                            'bbox_x_mm', 'bbox_y_mm', 'bbox_z_mm', 'volume_cm3', 'est_weight_grams',
                            'geometry_status', 'geometry_error', 'geometry_computed_at']);
      NEW := jsonb_populate_record(NEW, keep);
      -- Tasarımcı modelini yayından kaldırabilir ama YAYINLAYAMAZ (admin onayı gerekir)
      IF coalesce(NEW.is_published, FALSE) AND NOT coalesce(OLD.is_published, FALSE) THEN
        NEW.is_published := FALSE;
      END IF;
      -- Dosya değişirse eski geometri geçersiz → yeniden hesaplanana kadar tahmin yok
      IF NEW.file_url IS DISTINCT FROM OLD.file_url THEN
        NEW.bbox_x_mm := NULL; NEW.bbox_y_mm := NULL; NEW.bbox_z_mm := NULL;
        NEW.volume_cm3 := NULL; NEW.est_weight_grams := NULL;
        NEW.geometry_status := NULL; NEW.geometry_error := NULL; NEW.geometry_computed_at := NULL;
      END IF;
    END IF;
    -- Ağırlık, dosyadan hesaplanan tahminin makul aralığında kalır (dilimleyici değeri girilebilir ama
    -- fiyatı düşürmek için uydurulamaz). Tahmin yoksa (henüz hesaplanmadı) dokunulmaz.
    IF NEW.est_weight_grams IS NOT NULL AND NEW.est_weight_grams > 0 THEN
      IF NEW.weight_grams IS NULL OR NEW.weight_grams <= 0 THEN
        NEW.weight_grams := NEW.est_weight_grams;
      ELSE
        NEW.weight_grams := LEAST(GREATEST(NEW.weight_grams, round(NEW.est_weight_grams * 0.6)), NEW.est_weight_grams * 2);
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_protect_model_columns ON models;
CREATE TRIGGER trg_protect_model_columns
  BEFORE INSERT OR UPDATE ON models FOR EACH ROW EXECUTE FUNCTION protect_model_columns();

-- ---------- 3) printer_machines ----------
CREATE TABLE IF NOT EXISTS printer_machines (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  printer_id        UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name              TEXT NOT NULL DEFAULT '',
  bed_x_mm          NUMERIC NOT NULL,
  bed_y_mm          NUMERIC NOT NULL,
  bed_z_mm          NUMERIC NOT NULL,
  machine_count     INTEGER NOT NULL DEFAULT 1,
  materials         TEXT[]  NOT NULL DEFAULT ARRAY['PLA']::TEXT[],
  daily_hours       NUMERIC NOT NULL DEFAULT 16,
  throughput_g_per_hour NUMERIC,           -- NULL = planlayıcı varsayılanı (12 g/saat)
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  verified          BOOLEAN NOT NULL DEFAULT FALSE,  -- admin doğruladı mı (yalnız admin/service-role)
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'printer_machines_ranges') THEN
    ALTER TABLE printer_machines ADD CONSTRAINT printer_machines_ranges CHECK (
      bed_x_mm BETWEEN 50 AND 2000 AND bed_y_mm BETWEEN 50 AND 2000 AND bed_z_mm BETWEEN 50 AND 2000
      AND machine_count BETWEEN 1 AND 200
      AND daily_hours > 0 AND daily_hours <= 24
      AND (throughput_g_per_hour IS NULL OR throughput_g_per_hour BETWEEN 1 AND 200)
      AND cardinality(materials) BETWEEN 1 AND 10
      AND char_length(name) <= 80
    );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_printer_machines_printer ON printer_machines(printer_id);

ALTER TABLE printer_machines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "printer_machines_own_read"   ON printer_machines;
DROP POLICY IF EXISTS "printer_machines_own_insert" ON printer_machines;
DROP POLICY IF EXISTS "printer_machines_own_update" ON printer_machines;
DROP POLICY IF EXISTS "printer_machines_own_delete" ON printer_machines;

CREATE POLICY "printer_machines_own_read" ON printer_machines FOR SELECT
  USING (printer_id = auth.uid() OR is_admin());
-- Yalnız yazıcı ortağı rolündeki kullanıcı kendi makinesini ekler (onay beklerken de profilini hazırlayabilsin)
CREATE POLICY "printer_machines_own_insert" ON printer_machines FOR INSERT
  WITH CHECK (printer_id = auth.uid()
              AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'printer_partner'));
CREATE POLICY "printer_machines_own_update" ON printer_machines FOR UPDATE
  USING (printer_id = auth.uid()) WITH CHECK (printer_id = auth.uid());
CREATE POLICY "printer_machines_own_delete" ON printer_machines FOR DELETE
  USING (printer_id = auth.uid());

REVOKE ALL ON printer_machines FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON printer_machines TO authenticated;

-- verified / printer_id / created_at kullanıcı tarafından değiştirilemez
CREATE OR REPLACE FUNCTION protect_printer_machine_columns() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.verified := FALSE;
      NEW.created_at := now();
    ELSE
      NEW.verified := OLD.verified;
      NEW.printer_id := OLD.printer_id;
      NEW.created_at := OLD.created_at;
      -- Tabla ölçüsü değişirse doğrulama düşer (admin yeniden bakmalı)
      IF (NEW.bed_x_mm, NEW.bed_y_mm, NEW.bed_z_mm, NEW.machine_count)
         IS DISTINCT FROM (OLD.bed_x_mm, OLD.bed_y_mm, OLD.bed_z_mm, OLD.machine_count) THEN
        NEW.verified := FALSE;
      END IF;
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_protect_printer_machine_columns ON printer_machines;
CREATE TRIGGER trg_protect_printer_machine_columns
  BEFORE INSERT OR UPDATE ON printer_machines FOR EACH ROW EXECUTE FUNCTION protect_printer_machine_columns();

-- Kontrol:
--   SELECT geometry_status, count(*) FROM models GROUP BY 1;
--   SELECT printer_id, sum(machine_count) FROM printer_machines WHERE is_active GROUP BY 1;

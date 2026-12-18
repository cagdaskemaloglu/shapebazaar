-- 019: Lisans/hak beyanı + bildirim-kaldırma (takedown) altyapısı. İdempotent.
--
--  1) models: yüklemede kaynak beyanı (özgün / lisanslı / türev) + kaynak adresi ve lisansı + hak beyanı zamanı.
--     Tarayıcıdan (anon key) eklenen her yeni modelde beyan ZORUNLU; zaman damgası sunucu saatidir (istemciye güvenme).
--     Ticari olmayan (NC) / türetilemez (ND) lisanslar listede yok → platformda satılamaz.
--  2) takedown_requests: hak sahibinin şikâyeti. Yalnız service-role yazar/okur (API: /api/takedown, /api/admin/takedowns).
--  3) resolve_takedown(): admin kararı tek işlemde (kaldırılırsa model yayından iner).
--
-- Deploy sırası: ÖNCE bu migration, SONRA kod (yeni yükleme formu beyan alanlarını gönderir; eski form beyansız
-- insert yaparsa reddedilir — bu yüzden migration ile kod arasındaki süre kısa tutulmalı).

-- ---------- 1) models: kaynak ve hak beyanı ----------
ALTER TABLE models ADD COLUMN IF NOT EXISTS source_type        TEXT;
ALTER TABLE models ADD COLUMN IF NOT EXISTS source_url         TEXT;
ALTER TABLE models ADD COLUMN IF NOT EXISTS source_license     TEXT;
ALTER TABLE models ADD COLUMN IF NOT EXISTS rights_declared_at TIMESTAMPTZ;

-- DROP + ADD: her çalıştırmada tanım güncel kalır (idempotent)
ALTER TABLE models DROP CONSTRAINT IF EXISTS models_source_type_check;
ALTER TABLE models ADD CONSTRAINT models_source_type_check
  CHECK (source_type IS NULL OR source_type IN ('original', 'licensed', 'remix'));
ALTER TABLE models DROP CONSTRAINT IF EXISTS models_source_license_check;
ALTER TABLE models ADD CONSTRAINT models_source_license_check
  CHECK (source_license IS NULL OR source_license IN ('cc0', 'cc-by', 'cc-by-sa', 'commercial', 'permission'));
-- Lisanslı/türev modelde kaynak adresi (http/https) ve lisans zorunlu.
-- NOT: NULL karşılaştırması CHECK'i geçirir → IS NOT NULL açıkça yazılır.
ALTER TABLE models DROP CONSTRAINT IF EXISTS models_source_detail_check;
ALTER TABLE models ADD CONSTRAINT models_source_detail_check
  CHECK (
    source_type IS NULL OR source_type = 'original'
    OR (source_url IS NOT NULL AND source_url ~* '^https?://' AND length(source_url) <= 500 AND source_license IS NOT NULL)
  );

CREATE OR REPLACE FUNCTION protect_model_rights() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.source_type IS NULL OR NEW.rights_declared_at IS NULL THEN
        RAISE EXCEPTION 'RIGHTS_DECLARATION_REQUIRED' USING ERRCODE = '23514';
      END IF;
      NEW.rights_declared_at := now();
    ELSE
      -- Beyan zamanı değiştirilemez; kaynak bilgisi değişirse beyan yenilenmiş sayılır
      IF (NEW.source_type, NEW.source_url, NEW.source_license)
         IS DISTINCT FROM (OLD.source_type, OLD.source_url, OLD.source_license) THEN
        IF NEW.source_type IS NULL THEN
          RAISE EXCEPTION 'RIGHTS_DECLARATION_REQUIRED' USING ERRCODE = '23514';
        END IF;
        NEW.rights_declared_at := now();
      ELSE
        NEW.rights_declared_at := OLD.rights_declared_at;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_protect_model_rights ON models;
CREATE TRIGGER trg_protect_model_rights
  BEFORE INSERT OR UPDATE ON models FOR EACH ROW EXECUTE FUNCTION protect_model_rights();

-- ---------- 2) takedown_requests ----------
CREATE TABLE IF NOT EXISTS takedown_requests (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id       UUID REFERENCES models(id) ON DELETE SET NULL,
  model_title    TEXT,                       -- model silinse de kayıtta kalsın
  designer_id    UUID,                       -- tekrar ihlal sayımı için (model silinse de)
  reporter_name  TEXT NOT NULL CHECK (length(reporter_name) BETWEEN 2 AND 100),
  reporter_email TEXT NOT NULL CHECK (length(reporter_email) BETWEEN 5 AND 200),
  reporter_role  TEXT NOT NULL CHECK (reporter_role IN ('owner', 'agent', 'other')),
  reason         TEXT NOT NULL CHECK (reason IN ('copyright', 'trademark', 'prohibited', 'other')),
  original_url   TEXT CHECK (original_url IS NULL OR length(original_url) <= 500),
  description    TEXT NOT NULL CHECK (length(description) BETWEEN 10 AND 5000),
  sworn          BOOLEAN NOT NULL CHECK (sworn),  -- "bilgilerin doğru olduğunu beyan ederim"
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'removed', 'rejected')),
  admin_note     TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at    TIMESTAMPTZ,
  resolved_by    UUID
);
CREATE INDEX IF NOT EXISTS takedown_requests_status_idx   ON takedown_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS takedown_requests_designer_idx ON takedown_requests (designer_id) WHERE status = 'removed';

ALTER TABLE takedown_requests ENABLE ROW LEVEL SECURITY;
-- Politika yok + yetki yok → yalnız service-role (RLS'i atlar)
REVOKE ALL ON takedown_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON takedown_requests TO service_role;

-- ---------- 3) resolve_takedown ----------
CREATE OR REPLACE FUNCTION resolve_takedown(p_id UUID, p_action TEXT, p_note TEXT, p_admin UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r takedown_requests;
BEGIN
  IF p_action NOT IN ('remove', 'reject') THEN RAISE EXCEPTION 'INVALID_ACTION'; END IF;

  UPDATE takedown_requests
     SET status = CASE p_action WHEN 'remove' THEN 'removed' ELSE 'rejected' END,
         admin_note = p_note, resolved_at = now(), resolved_by = p_admin
   WHERE id = p_id AND status = 'open'
  RETURNING * INTO r;
  IF NOT FOUND THEN RAISE EXCEPTION 'TAKEDOWN_NOT_OPEN'; END IF;

  IF p_action = 'remove' AND r.model_id IS NOT NULL THEN
    UPDATE models SET is_published = FALSE WHERE id = r.model_id;
  END IF;

  RETURN jsonb_build_object(
    'status', r.status,
    'model_id', r.model_id,
    'designer_strikes', (SELECT count(*) FROM takedown_requests WHERE designer_id = r.designer_id AND status = 'removed')
  );
END $$;

REVOKE ALL ON FUNCTION resolve_takedown(UUID, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION resolve_takedown(UUID, TEXT, TEXT, UUID) TO service_role;

-- Kontrol:
--   SELECT status, count(*) FROM takedown_requests GROUP BY 1;
--   SELECT count(*) FROM models WHERE source_type IS NULL;   -- 019 öncesi yüklenen modeller (beyan yok)

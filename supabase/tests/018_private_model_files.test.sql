-- 018: model-files bucket'ı private; security_audit.sql SORGU 1'in tüm kontrolleri temiz kurulumda true.
\set ON_ERROR_STOP 1
BEGIN;
-- Canlıdaki sapmayı taklit et: bucket public'e çevrilmiş → 018 tekrar private yapmalı
UPDATE storage.buckets SET public = true WHERE id = 'model-files';
\ir ../migrations/018_private_model_files.sql
DO $$ BEGIN
  ASSERT (SELECT public FROM storage.buckets WHERE id = 'model-files') = false, 'model-files private olmalı';
  ASSERT (SELECT public FROM storage.buckets WHERE id = 'model-thumbnails') = true, 'küçük resimler public kalmalı';
END $$;
ROLLBACK;

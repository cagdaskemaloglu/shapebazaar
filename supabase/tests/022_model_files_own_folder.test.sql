-- 022: model-files'a herkes yalnız kendi klasörüne yükler ve yalnız kendi dosyasını okur.
\set ON_ERROR_STOP 1
BEGIN;
-- Canlıdaki sapmayı taklit et: 002 politikaları yok, yerine gevşek "herkes her yere yükler" politikası
DROP POLICY IF EXISTS "model_files_upload" ON storage.objects;
DROP POLICY IF EXISTS "model_files_owner_read" ON storage.objects;
CREATE POLICY "model_files_auth_upload" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'model-files' AND auth.role() = 'authenticated');
\ir ../migrations/022_model_files_own_folder.sql
\ir ../migrations/022_model_files_own_folder.sql

INSERT INTO storage.objects (bucket_id, name) VALUES
  ('model-files', 'bbbbbbbb-0000-0000-0000-000000000002/eski.stl');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

-- kendi klasörüne yükleyebilir
INSERT INTO storage.objects (bucket_id, name) VALUES ('model-files', 'aaaaaaaa-0000-0000-0000-000000000001/m1.stl');

-- başkasının klasörüne ve köke yükleyemez
DO $$ BEGIN
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('model-files', 'bbbbbbbb-0000-0000-0000-000000000002/sahte.stl');
    RAISE EXCEPTION 'başkasının klasörüne yükleme reddedilmeliydi';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('model-files', 'kok.stl');
    RAISE EXCEPTION 'kök klasöre yükleme reddedilmeliydi';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  -- yalnız kendi dosyasını görür
  ASSERT (SELECT count(*) FROM storage.objects WHERE bucket_id = 'model-files') = 1, 'yalnız kendi dosyası görünmeli';
  -- güncelleme yok (yayındaki dosya değiştirilemez)
  UPDATE storage.objects SET name = 'aaaaaaaa-0000-0000-0000-000000000001/m2.stl' WHERE bucket_id = 'model-files';
  ASSERT NOT FOUND, 'model-files güncellenememeli';
END $$;
RESET ROLE;
DO $$ BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND policyname = 'model_files_auth_upload'),
    'gevşek politika kalkmalı';
END $$;
ROLLBACK;

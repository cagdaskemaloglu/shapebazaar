-- ============================================================
-- 022 — model-files: herkes yalnız KENDİ klasörüne yükler
-- ============================================================
-- Sorun (18 Aralık 2026 denetimi, SORGU 4): canlıda 002'nin `model_files_upload` politikası yoktu; yerine
-- panelden eklenmiş `model_files_auth_upload` vardı: giriş yapmış HERKES `model-files`'ın HERHANGİ bir
-- klasörüne dosya yükleyebiliyordu (kendi klasörü şartı yok). Üzerine yazma/silme yoktu, ama başkasının
-- klasörüne dosya bırakmak (sahte "tasarımcı dosyası", kota doldurma) mümkündü. Sahibin kendi dosyasını
-- okuma politikası (`model_files_owner_read`) da canlıda eksikti.
-- Çözüm: gevşek politika kaldırılır; 002'deki tanımlar (kendi klasörüne yükleme + kendi dosyasını okuma)
-- yeniden kurulur. Yükleme yolu `<auth.uid()>/<modelId>.<fmt>` (lib/storage.ts `uploadModelFile`) → etkilenmez.
-- Güncelleme (UPDATE) politikası bilerek YOK: yayındaki dosyanın içeriği değiştirilemesin; her yükleme yeni yol.
-- DEPLOY SIRASI: bağımsız (kod değişmez). İdempotent.

DROP POLICY IF EXISTS "model_files_auth_upload" ON storage.objects;

DROP POLICY IF EXISTS "model_files_upload" ON storage.objects;
CREATE POLICY "model_files_upload"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'model-files'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "model_files_owner_read" ON storage.objects;
CREATE POLICY "model_files_owner_read"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'model-files'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

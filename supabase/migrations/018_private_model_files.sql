-- ============================================================
-- 018 — Model dosyaları özel (lisans koruması)
-- ============================================================
-- Sorun: `model-files` bucket'ı canlıda public'ti (002 private tanımlıyordu; canlı şema sapmış).
-- Public bucket'ta `/storage/v1/object/public/model-files/<designerId>/<modelId>.<fmt>` adresi RLS'e
-- bakılmadan herkese servis edilir → yayında olmayanlar dahil her ücretli/lisanslı orijinal dosya
-- indirilebiliyordu.
-- Çözüm: bucket private. Görüntüleyici dosyayı `GET /api/models/view-url` ile kısa süreli imzalı
-- adresle yükler; yazıcı `api/partner/download` ile imzalı adres alır; sunucu service-role ile okur.
--
-- DEPLOY SIRASI: ÖNCE kod (view-url'li sürüm) canlıya çıkmalı, SONRA bu migration çalıştırılmalı.
-- Ters sırada, eski sürümdeki görüntüleyici (public adres) dosyayı yükleyemez.
-- İdempotent: tekrar çalıştırmak zararsız.

UPDATE storage.buckets SET public = false WHERE id = 'model-files' AND public IS DISTINCT FROM false;

-- Panelden elle eklenmiş olabilecek "herkes okuyabilir" politikalarını temizle (bilinen adlar).
-- Diğer beklenmedik politikalar için: supabase/checks/security_audit.sql SORGU 4.
DROP POLICY IF EXISTS "model_files_public_read" ON storage.objects;
DROP POLICY IF EXISTS "Public read model-files" ON storage.objects;
DROP POLICY IF EXISTS "Public Access" ON storage.objects;

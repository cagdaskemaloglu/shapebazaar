-- ============================================================
-- 021 — print_jobs yazmaları yalnız sunucuda (üstlenme / baskıya alma)
-- ============================================================
-- Sorun: 008, onaylı yazıcıya `print_jobs` üzerinde `UPDATE (status, printer_id, claimed_at, deadline)`
-- kolon yetkisi + `printjobs_partner_update` politikası veriyordu; panel işi tarayıcıdan üstleniyor ve
-- `deadline`'ı istemci hesaplıyordu. 015 tetikleyicisi (`protect_print_job_transitions`) yalnız durum
-- geçişlerine bakar. Bir yazıcı PostgREST'e doğrudan istek atıp:
--   • `deadline`'ı istediği tarihe (ör. bir yıl sonraya) yazabiliyordu → `reset-print-jobs` cron'u ve
--     panel listesi işi hiç havuza döndürmüyordu (sipariş rehin kalır);
--   • `print_jobs.region` ≠ kendi bölgesi olan işleri üstlenebiliyordu.
-- Çözüm: tarayıcının UPDATE yetkisi ve politikası kaldırılır. Üstlenme `POST /api/partner/jobs/claim`,
-- baskıya alma `POST /api/partner/jobs/start-printing` ile — onaylı yazıcı, bölge, durum ve süre sunucuda
-- (service-role) doğrulanıp hesaplanır. Okuma (`printjobs_partner_read` + SELECT) değişmez.
-- 015 tetikleyicisi derinlemesine savunma olarak yerinde kalır.
--
-- DEPLOY SIRASI: ÖNCE kod (yazıcı paneli yeni API'leri çağıran sürüm), SONRA bu migration (021).
-- Ters sırada eski panelin "Üstlen" / "Baskıya Al" düğmeleri yetki hatası alır (iş alınamaz; veri bozulmaz).
-- İdempotent: tekrar çalıştırmak zararsız.

-- 1) Kolon ve tablo düzeyinde UPDATE yetkisi (008'in kolon yetkisi + olası elle verilmiş tablo yetkisi)
REVOKE UPDATE (status, printer_id, claimed_at, deadline) ON print_jobs FROM anon, authenticated;
REVOKE UPDATE ON print_jobs FROM PUBLIC, anon, authenticated;

-- 2) 008'in güncelleme politikası + panelden elle eklenmiş olabilecek diğer UPDATE politikaları
DROP POLICY IF EXISTS "printjobs_partner_update" ON print_jobs;
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT policyname FROM pg_policies
            WHERE schemaname = 'public' AND tablename = 'print_jobs' AND cmd = 'UPDATE'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON print_jobs', r.policyname);
  END LOOP;
END $$;

-- Kontrol (supabase/checks/security_audit.sql SORGU 1, "print_jobs: tarayıcı UPDATE edemez (021)"):
--   SELECT has_any_column_privilege('authenticated', 'public.print_jobs', 'UPDATE');   -- false
--   SELECT policyname FROM pg_policies WHERE tablename = 'print_jobs' AND cmd IN ('UPDATE', 'ALL');  -- boş

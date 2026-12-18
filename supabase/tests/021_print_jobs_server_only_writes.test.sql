-- 021: yazıcı `print_jobs`'u tarayıcıdan (authenticated) güncelleyemez — üstlenme/baskıya alma yalnız sunucu
-- API'leri (service-role) ile. Okuma (havuz + kendi işleri) çalışmaya devam eder.
\set ON_ERROR_STOP 1
BEGIN;

-- Canlıdaki/eski durumu taklit et: 008'in kolon yetkisi + politikası + elle eklenmiş başka bir UPDATE politikası
GRANT UPDATE (status, printer_id, claimed_at, deadline) ON print_jobs TO authenticated;
DROP POLICY IF EXISTS "printjobs_partner_update" ON print_jobs;
CREATE POLICY "printjobs_partner_update" ON print_jobs FOR UPDATE USING (true) WITH CHECK (printer_id = auth.uid());
DROP POLICY IF EXISTS "Partners can claim jobs (manual)" ON print_jobs;
CREATE POLICY "Partners can claim jobs (manual)" ON print_jobs FOR UPDATE USING (true);
\ir ../migrations/021_print_jobs_server_only_writes.sql
\ir ../migrations/021_print_jobs_server_only_writes.sql

DO $$ BEGIN
  ASSERT NOT has_any_column_privilege('authenticated', 'public.print_jobs', 'UPDATE'), 'authenticated UPDATE yetkisi kalmamalı';
  ASSERT NOT has_any_column_privilege('anon', 'public.print_jobs', 'UPDATE'), 'anon UPDATE yetkisi kalmamalı';
  ASSERT NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'print_jobs' AND cmd = 'UPDATE'), 'UPDATE politikası kalmamalı';
  ASSERT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'print_jobs' AND policyname = 'printjobs_partner_read'), 'okuma politikası kalmalı';
  ASSERT has_table_privilege('authenticated', 'public.print_jobs', 'SELECT'), 'authenticated okuyabilmeli';
END $$;

-- Senaryo: onaylı yazıcı, havuzdaki iş
INSERT INTO auth.users (id, email) VALUES
  ('cccccccc-0000-0000-0000-000000000001', 'buyer19@test'),
  ('cccccccc-0000-0000-0000-000000000002', 'printer19@test');
UPDATE profiles SET is_partner_approved = true, role = 'printer_partner' WHERE id = 'cccccccc-0000-0000-0000-000000000002';
INSERT INTO orders (id, buyer_id, status, model_price, total_amount)
VALUES ('dddddddd-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'paid', 0, 500);
INSERT INTO print_jobs (id, order_id, status, region)
VALUES ('eeeeeeee-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 'available', 'DE');

-- Yazıcı olarak (PostgREST'in yaptığı gibi): rol authenticated, JWT sub = yazıcı
SET LOCAL ROLE authenticated;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000002', true); END $$;

DO $$
DECLARE n INT;
BEGIN
  -- Okuma çalışır (printjobs_partner_read)
  SELECT count(*) INTO n FROM print_jobs WHERE id = 'eeeeeeee-0000-0000-0000-000000000001';
  ASSERT n = 1, 'onaylı yazıcı havuzdaki işi görmeli';

  -- Eski saldırı: başka bölgenin işini bir yıllık süreyle üstlen → yetki hatası
  BEGIN
    UPDATE print_jobs
       SET status = 'claimed', printer_id = auth.uid(), claimed_at = now(), deadline = now() + interval '365 days'
     WHERE id = 'eeeeeeee-0000-0000-0000-000000000001';
    RAISE EXCEPTION 'UPDATE reddedilmeliydi';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Yalnız deadline uzatma da yasak
  BEGIN
    UPDATE print_jobs SET deadline = now() + interval '365 days' WHERE id = 'eeeeeeee-0000-0000-0000-000000000001';
    RAISE EXCEPTION 'deadline UPDATE reddedilmeliydi';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

RESET ROLE;
DO $$ BEGIN
  ASSERT (SELECT status FROM print_jobs WHERE id = 'eeeeeeee-0000-0000-0000-000000000001') = 'available', 'iş havuzda kalmalı';
  ASSERT (SELECT deadline FROM print_jobs WHERE id = 'eeeeeeee-0000-0000-0000-000000000001') IS NULL, 'deadline değişmemeli';
END $$;

-- Sunucu (service-role) üstlenmeyi yapabilir: API'nin koşullu güncellemesi; ikinci deneme 0 satır (409)
SET LOCAL ROLE service_role;
DO $$
DECLARE n INT;
BEGIN
  UPDATE print_jobs
     SET status = 'claimed', printer_id = 'cccccccc-0000-0000-0000-000000000002', claimed_at = now(), deadline = now() + interval '48 hours'
   WHERE id = 'eeeeeeee-0000-0000-0000-000000000001' AND status = 'available';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 1, 'service-role üstlenebilmeli';
  UPDATE print_jobs
     SET status = 'claimed', printer_id = 'cccccccc-0000-0000-0000-000000000001'
   WHERE id = 'eeeeeeee-0000-0000-0000-000000000001' AND status = 'available';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0, 'alınmış iş ikinci kez üstlenilememeli';
  UPDATE print_jobs SET status = 'printing', deadline = now() + interval '48 hours'
   WHERE id = 'eeeeeeee-0000-0000-0000-000000000001' AND status = 'claimed' AND printer_id = 'cccccccc-0000-0000-0000-000000000002';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 1, 'service-role baskıya alabilmeli';
END $$;
RESET ROLE;

ROLLBACK;

-- 019: yüklemede hak beyanı zorunlu (tarayıcıdan), NC lisans yok, takedown yalnız service-role, resolve_takedown tek işlem.
\set ON_ERROR_STOP 1
BEGIN;

INSERT INTO auth.users (id, email) VALUES ('cccccccc-0000-0000-0000-000000000001', 'designer@test');
INSERT INTO profiles (id) VALUES ('cccccccc-0000-0000-0000-000000000001') ON CONFLICT DO NOTHING;

-- Tasarımcı olarak (anon key + JWT)
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000001', true);

DO $$
DECLARE d UUID := 'cccccccc-0000-0000-0000-000000000001'; ok BOOLEAN; t TIMESTAMPTZ;
BEGIN
  -- Beyansız yükleme reddedilir
  BEGIN
    INSERT INTO models (designer_id, title, file_url, file_format) VALUES (d, 'Beyansız', 'x/a.stl', 'stl');
    ok := true;
  EXCEPTION WHEN check_violation THEN ok := false; END;
  ASSERT NOT ok, 'beyansız model eklenmemeli';

  -- NC lisans listede yok
  BEGIN
    INSERT INTO models (designer_id, title, file_url, file_format, source_type, source_url, source_license, rights_declared_at)
    VALUES (d, 'NC', 'x/b.stl', 'stl', 'licensed', 'https://ornek.com/m', 'cc-by-nc', now());
    ok := true;
  EXCEPTION WHEN check_violation THEN ok := false; END;
  ASSERT NOT ok, 'NC lisanslı model eklenmemeli';

  -- Lisanslıda kaynak adresi zorunlu
  BEGIN
    INSERT INTO models (designer_id, title, file_url, file_format, source_type, source_license, rights_declared_at)
    VALUES (d, 'Adressiz', 'x/c.stl', 'stl', 'licensed', 'cc-by', now());
    ok := true;
  EXCEPTION WHEN check_violation THEN ok := false; END;
  ASSERT NOT ok, 'kaynaksız lisanslı model eklenmemeli';

  -- Özgün model: istemcinin verdiği tarih yok sayılır, sunucu saati yazılır
  INSERT INTO models (id, designer_id, title, file_url, file_format, source_type, rights_declared_at)
  VALUES ('dddddddd-0000-0000-0000-000000000001', d, 'Özgün', 'x/d.stl', 'stl', 'original', '2000-01-01');
  SELECT rights_declared_at INTO t FROM models WHERE id = 'dddddddd-0000-0000-0000-000000000001';
  ASSERT t > now() - interval '1 minute', 'beyan zamanı sunucu saati olmalı: ' || t;

  -- Beyan zamanı sonradan değiştirilemez
  UPDATE models SET rights_declared_at = '2000-01-01', title = 'Özgün 2' WHERE id = 'dddddddd-0000-0000-0000-000000000001';
  SELECT rights_declared_at INTO t FROM models WHERE id = 'dddddddd-0000-0000-0000-000000000001';
  ASSERT t > now() - interval '1 minute', 'beyan zamanı değiştirilememeli';

  -- Takedown tablosu tarayıcıya kapalı
  BEGIN
    PERFORM 1 FROM takedown_requests;
    ok := true;
  EXCEPTION WHEN insufficient_privilege THEN ok := false; END;
  ASSERT NOT ok, 'authenticated takedown_requests okuyamamalı';

  BEGIN
    PERFORM resolve_takedown(gen_random_uuid(), 'reject', NULL, d);
    ok := true;
  EXCEPTION WHEN insufficient_privilege THEN ok := false; END;
  ASSERT NOT ok, 'authenticated resolve_takedown çağıramamalı';
END $$;

RESET ROLE;

-- Admin (service-role) akışı
DO $$
DECLARE r JSONB; ok BOOLEAN; tid UUID;
BEGIN
  UPDATE models SET is_published = true WHERE id = 'dddddddd-0000-0000-0000-000000000001';
  INSERT INTO takedown_requests (model_id, model_title, designer_id, reporter_name, reporter_email, reporter_role, reason, description, sworn)
  VALUES ('dddddddd-0000-0000-0000-000000000001', 'Özgün 2', 'cccccccc-0000-0000-0000-000000000001',
          'Hak Sahibi', 'hak@ornek.com', 'owner', 'copyright', 'Bu model benim tasarımımın kopyası.', true)
  RETURNING id INTO tid;

  -- sworn=false kabul edilmez
  BEGIN
    INSERT INTO takedown_requests (reporter_name, reporter_email, reporter_role, reason, description, sworn)
    VALUES ('X Y', 'x@y.com', 'other', 'other', 'açıklama açıklama', false);
    ok := true;
  EXCEPTION WHEN check_violation THEN ok := false; END;
  ASSERT NOT ok, 'beyansız şikâyet eklenmemeli';

  r := resolve_takedown(tid, 'remove', 'Kanıt yeterli', NULL);
  ASSERT r->>'status' = 'removed' AND (r->>'designer_strikes')::int = 1, 'kaldırma sonucu: ' || r::text;
  ASSERT (SELECT is_published FROM models WHERE id = 'dddddddd-0000-0000-0000-000000000001') = false, 'model yayından inmeli';

  -- Kapanmış şikâyet tekrar işlenemez
  BEGIN
    PERFORM resolve_takedown(tid, 'reject', NULL, NULL);
    ok := true;
  EXCEPTION WHEN raise_exception THEN ok := false; END;
  ASSERT NOT ok, 'kapanmış şikâyet tekrar işlenmemeli';
END $$;

ROLLBACK;

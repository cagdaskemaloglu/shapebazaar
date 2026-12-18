-- 024: kargo/teslim zamanları tetikleyiciyle dolar; sorun bildirimi kuralları; alıcı yalnız kendi bildirimini okur.
\set ON_ERROR_STOP 1
BEGIN;
INSERT INTO auth.users (id, email) VALUES
  ('d1000000-0000-0000-0000-000000000001', 'buyer@test'),
  ('d1000000-0000-0000-0000-000000000002', 'other@test');
INSERT INTO orders (id, buyer_id, status, model_price, total_amount) VALUES
  ('d2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'paid', 10, 10),
  ('d2000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000002', 'paid', 10, 10);

-- Tekrar çalıştırma zararsız (geri doldurma dahil)
\ir ../migrations/024_delivery_auto_confirm_and_disputes.sql

DO $$
DECLARE s TIMESTAMPTZ;
BEGIN
  UPDATE orders SET status = 'shipped' WHERE id = 'd2000000-0000-0000-0000-000000000001';
  SELECT shipped_at INTO s FROM orders WHERE id = 'd2000000-0000-0000-0000-000000000001';
  ASSERT s IS NOT NULL, 'shipped olunca shipped_at dolmalı';
  -- aynı durumda başka bir güncelleme zamanı değiştirmez
  UPDATE orders SET status = 'shipped', tracking_number = 'X' WHERE id = 'd2000000-0000-0000-0000-000000000001';
  ASSERT (SELECT shipped_at FROM orders WHERE id = 'd2000000-0000-0000-0000-000000000001') = s, 'shipped_at korunmalı';
  UPDATE orders SET status = 'delivered' WHERE id = 'd2000000-0000-0000-0000-000000000001';
  ASSERT (SELECT delivered_at FROM orders WHERE id = 'd2000000-0000-0000-0000-000000000001') IS NOT NULL, 'delivered_at dolmalı';

  BEGIN
    UPDATE orders SET delivery_confirmed_by = 'admin' WHERE id = 'd2000000-0000-0000-0000-000000000001';
    RAISE EXCEPTION 'geçersiz onaylayan reddedilmeliydi';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- Sorun bildirimi: tek açık bildirim, kısa açıklama ve 4'ten fazla fotoğraf reddedilir
  INSERT INTO order_disputes (order_id, buyer_id, reason, description)
    VALUES ('d2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'damaged', 'Kutu ezik geldi, parça kırık');
  BEGIN
    INSERT INTO order_disputes (order_id, buyer_id, reason, description)
      VALUES ('d2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'other', 'İkinci açık bildirim');
    RAISE EXCEPTION 'ikinci açık bildirim reddedilmeliydi';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO order_disputes (order_id, buyer_id, reason, description)
      VALUES ('d2000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000002', 'damaged', 'kısa');
    RAISE EXCEPTION 'kısa açıklama reddedilmeliydi';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO order_disputes (order_id, buyer_id, reason, description, photo_paths)
      VALUES ('d2000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000002', 'damaged', 'Beş fotoğraf denemesi', ARRAY['a','b','c','d','e']);
    RAISE EXCEPTION '5 fotoğraf reddedilmeliydi';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- kapanan bildirimde kapanış zamanı zorunlu
  BEGIN
    UPDATE order_disputes SET status = 'resolved' WHERE order_id = 'd2000000-0000-0000-0000-000000000001';
    RAISE EXCEPTION 'resolved_at olmadan kapanış reddedilmeliydi';
  EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO order_disputes (order_id, buyer_id, reason, description)
    VALUES ('d2000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000002', 'quality', 'Katman kayması var');
  ASSERT (SELECT public FROM storage.buckets WHERE id = 'dispute-photos') = false, 'dispute-photos özel olmalı';
END $$;

-- Alıcı yalnız kendi bildirimini görür ve yazamaz
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'd1000000-0000-0000-0000-000000000001', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM order_disputes) = 1, 'yalnız kendi bildirimi görünmeli';
  BEGIN
    INSERT INTO order_disputes (order_id, buyer_id, reason, description)
      VALUES ('d2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'other', 'Tarayıcıdan doğrudan yazma');
    RAISE EXCEPTION 'tarayıcıdan ekleme reddedilmeliydi';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE order_disputes SET status = 'resolved', resolved_at = now();
    RAISE EXCEPTION 'tarayıcıdan güncelleme reddedilmeliydi';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;

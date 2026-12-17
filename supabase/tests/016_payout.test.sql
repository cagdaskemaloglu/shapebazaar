-- 016: payout_order_delivery() — durum geçişi + kazançlar tek işlemde, tekrar yazılamaz, defter = bakiye.
-- run.sh tarafından tüm migration'lar uygulandıktan sonra çalıştırılır (temiz geçici veritabanı).
\set ON_ERROR_STOP 1
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'buyer@test'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'printer@test'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'designer@test'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'other@test');

INSERT INTO orders (id, buyer_id, status, model_price, total_amount)
VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'shipped', 0, 500),
       ('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'paid',    0, 500);

DO $$
DECLARE
  credits JSONB := '[
    {"user_id":"aaaaaaaa-0000-0000-0000-000000000002","amount":120.50,"description":"Baskı","payout_key":"print:1"},
    {"user_id":"aaaaaaaa-0000-0000-0000-000000000002","amount":150,"description":"Kargo","payout_key":"ship:1"},
    {"user_id":"aaaaaaaa-0000-0000-0000-000000000003","amount":45,"description":"Tasarım","payout_key":"design:x"},
    {"user_id":"aaaaaaaa-0000-0000-0000-000000000003","amount":0,"description":"Sıfır","payout_key":"design:zero"}
  ]';
  r JSONB;
  bal NUMERIC;
  cnt INT;
BEGIN
  -- Başkasının siparişi: geçiş yok, kazanç yok
  r := payout_order_delivery('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000004', credits);
  ASSERT (r->>'delivered')::boolean = false, 'başkasının siparişi onaylanmamalı';
  -- Henüz kargoda değil: geçiş yok
  r := payout_order_delivery('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', credits);
  ASSERT (r->>'delivered')::boolean = false, 'paid durumundaki sipariş onaylanmamalı';
  SELECT count(*) INTO cnt FROM wallet_transactions;
  ASSERT cnt = 0, 'reddedilen çağrılar hareket yazmamalı';

  -- Doğru çağrı: 3 kazanç (sıfır tutar atlanır)
  r := payout_order_delivery('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', credits);
  ASSERT (r->>'delivered')::boolean AND (r->>'credited')::int = 3, 'ilk onay 3 kazanç yazmalı: ' || r::text;
  SELECT wallet_balance INTO bal FROM profiles WHERE id = 'aaaaaaaa-0000-0000-0000-000000000002';
  ASSERT bal = 270.50, 'yazıcı bakiyesi 270.50 olmalı, ' || bal;
  SELECT wallet_balance INTO bal FROM profiles WHERE id = 'aaaaaaaa-0000-0000-0000-000000000003';
  ASSERT bal = 45, 'tasarımcı bakiyesi 45 olmalı, ' || bal;
  ASSERT (SELECT status FROM orders WHERE id = 'bbbbbbbb-0000-0000-0000-000000000001') = 'delivered', 'durum delivered olmalı';

  -- İkinci çağrı (çift tıklama): hiçbir şey yazılmaz
  r := payout_order_delivery('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', credits);
  ASSERT (r->>'delivered')::boolean = false, 'ikinci onay reddedilmeli';
  SELECT count(*) INTO cnt FROM wallet_transactions;
  ASSERT cnt = 3, 'çift onayda hareket sayısı 3 kalmalı, ' || cnt;

  -- Mutabakat: herkes tutmalı
  SELECT count(*) INTO cnt FROM wallet_reconciliation() w WHERE w.wallet_balance <> w.hareket_toplami;
  ASSERT cnt = 0, 'defter ile bakiye tutmalı';
END $$;

-- Aynı anahtar tekrar gelirse (ör. sipariş elle 'shipped'e geri alındı) bakiye ikinci kez artmaz
UPDATE orders SET status = 'shipped' WHERE id = 'bbbbbbbb-0000-0000-0000-000000000001';
DO $$
DECLARE r JSONB; bal NUMERIC;
BEGIN
  r := payout_order_delivery('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
       '[{"user_id":"aaaaaaaa-0000-0000-0000-000000000002","amount":120.50,"description":"Baskı","payout_key":"print:1"}]');
  ASSERT (r->>'credited')::int = 0, 'aynı payout_key ikinci kez yazılmamalı';
  SELECT wallet_balance INTO bal FROM profiles WHERE id = 'aaaaaaaa-0000-0000-0000-000000000002';
  ASSERT bal = 270.50, 'bakiye değişmemeli, ' || bal;
END $$;

-- Hatalı kazanç (olmayan profil) → TÜM işlem geri alınır, sipariş 'shipped' kalır
UPDATE orders SET status = 'shipped' WHERE id = 'bbbbbbbb-0000-0000-0000-000000000001';
DO $$
DECLARE ok BOOLEAN := false; bal NUMERIC;
BEGIN
  BEGIN
    PERFORM payout_order_delivery('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
      '[{"user_id":"aaaaaaaa-0000-0000-0000-000000000002","amount":10,"description":"A","payout_key":"print:2"},
        {"user_id":"cccccccc-0000-0000-0000-000000000009","amount":10,"description":"B","payout_key":"print:3"}]');
  EXCEPTION WHEN OTHERS THEN ok := true;
  END;
  ASSERT ok, 'olmayan kullanıcıya kazanç hata vermeli';
  ASSERT (SELECT status FROM orders WHERE id = 'bbbbbbbb-0000-0000-0000-000000000001') = 'shipped', 'hata sonrası sipariş shipped kalmalı';
  SELECT wallet_balance INTO bal FROM profiles WHERE id = 'aaaaaaaa-0000-0000-0000-000000000002';
  ASSERT bal = 270.50, 'hata sonrası ilk kazanç da geri alınmalı, ' || bal;
END $$;

-- Yetki: kullanıcılar fonksiyonları çağıramaz
DO $$ BEGIN
  ASSERT NOT has_function_privilege('anon', 'payout_order_delivery(uuid,uuid,jsonb)', 'EXECUTE'), 'anon çağıramamalı';
  ASSERT NOT has_function_privilege('authenticated', 'payout_order_delivery(uuid,uuid,jsonb)', 'EXECUTE'), 'authenticated çağıramamalı';
  ASSERT has_function_privilege('service_role', 'payout_order_delivery(uuid,uuid,jsonb)', 'EXECUTE'), 'service_role çağırabilmeli';
  ASSERT NOT has_function_privilege('authenticated', 'wallet_reconciliation()', 'EXECUTE'), 'mutabakat kullanıcıya kapalı';
END $$;

ROLLBACK;

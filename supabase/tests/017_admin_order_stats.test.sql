-- 017: admin_order_stats() — yalnız ödenmiş ve iptal/iade edilmemiş siparişler GMV'ye girer; tüm tablo sayılır.
\set ON_ERROR_STOP 1
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('dddddddd-0000-0000-0000-000000000001', 'a@test'),
  ('dddddddd-0000-0000-0000-000000000002', 'b@test');

-- a: 2 ödenmiş (tekrar eden alıcı), 1 bekleyen; b: 1 ödenmiş + 1 iade
INSERT INTO orders (buyer_id, status, model_price, total_amount, paid_at, created_at) VALUES
  ('dddddddd-0000-0000-0000-000000000001', 'delivered', 0, 100,  now() - interval '40 days', now() - interval '40 days'),
  ('dddddddd-0000-0000-0000-000000000001', 'paid',      0, 300,  now() - interval '2 days',  now() - interval '2 days'),
  ('dddddddd-0000-0000-0000-000000000001', 'pending',   0, 9999, NULL,                       now()),
  ('dddddddd-0000-0000-0000-000000000002', 'shipped',   0, 200,  now() - interval '1 day',   now() - interval '1 day'),
  ('dddddddd-0000-0000-0000-000000000002', 'refunded',  0, 50,   now() - interval '3 days',  now() - interval '3 days');

-- 51 eski ödenmiş sipariş: eski kod son 50'ye bakıyordu, burada hepsi sayılmalı
INSERT INTO orders (buyer_id, status, model_price, total_amount, paid_at, created_at)
SELECT 'dddddddd-0000-0000-0000-000000000002', 'delivered', 0, 10, now() - interval '100 days', now() - interval '100 days'
  FROM generate_series(1, 51);

DO $$
DECLARE s JSONB := admin_order_stats();
BEGIN
  ASSERT (s->>'paid_orders')::int = 54, 'ödenmiş (iade hariç) 54 olmalı: ' || s::text;
  ASSERT (s->>'gmv')::numeric = 100 + 300 + 200 + 510, 'GMV 1110 olmalı: ' || s::text;
  ASSERT (s->>'refunded_orders')::int = 1 AND (s->>'refunded_amount')::numeric = 50, 'iade 1 / 50: ' || s::text;
  ASSERT (s->>'paid_orders_30d')::int = 2 AND (s->>'gmv_30d')::numeric = 500, 'son 30 gün 2 / 500: ' || s::text;
  ASSERT (s->>'paying_buyers')::int = 2 AND (s->>'repeat_buyers')::int = 2, 'alıcılar 2 / tekrar 2: ' || s::text;
  ASSERT (s->>'all_orders')::int = 56, 'tüm siparişler 56: ' || s::text;
  ASSERT (s->'status_counts'->>'pending')::int = 1, 'pending sayısı 1: ' || s::text;
  ASSERT NOT has_function_privilege('authenticated', 'admin_order_stats()', 'EXECUTE'), 'kullanıcı çağıramamalı';
END $$;

ROLLBACK;

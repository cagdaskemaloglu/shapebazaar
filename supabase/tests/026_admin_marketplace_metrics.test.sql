-- 026: admin_marketplace_metrics() — platform payı, zamanında kargo, onay kaynağı, sorun oranı, yazıcı tablosu.
\set ON_ERROR_STOP 1
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('eeeeeeee-0000-0000-0000-000000000001', 'buyer@test'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'printer@test'),
  ('eeeeeeee-0000-0000-0000-000000000003', 'designer@test');
INSERT INTO profiles (id) VALUES
  ('eeeeeeee-0000-0000-0000-000000000001'), ('eeeeeeee-0000-0000-0000-000000000002'), ('eeeeeeee-0000-0000-0000-000000000003')
  ON CONFLICT DO NOTHING;
UPDATE profiles SET full_name = 'Yazıcı Ali' WHERE id = 'eeeeeeee-0000-0000-0000-000000000002';

-- o1: teslim (alıcı onayı), 2 günde kargolandı → zamanında; 1000 ₺, kazançlar 700 + 100
-- o2: teslim (otomatik), 8 günde kargolandı → gecikmeli; 500 ₺, kazanç 400
-- o3: tarihli, due_at'ten önce kargolandı → zamanında; henüz teslim edilmedi
-- o4: 200 gün önce teslim → pencere dışı
INSERT INTO orders (id, buyer_id, status, model_price, total_amount, paid_at, created_at) VALUES
  ('eeeeeeee-1000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'paid', 0, 1000, now() - interval '20 days', now() - interval '20 days'),
  ('eeeeeeee-1000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000001', 'paid', 0, 500,  now() - interval '30 days', now() - interval '30 days'),
  ('eeeeeeee-1000-0000-0000-000000000003', 'eeeeeeee-0000-0000-0000-000000000001', 'paid', 0, 300,  now() - interval '10 days', now() - interval '10 days'),
  ('eeeeeeee-1000-0000-0000-000000000004', 'eeeeeeee-0000-0000-0000-000000000001', 'paid', 0, 9999, now() - interval '210 days', now() - interval '210 days');
UPDATE orders SET status = 'delivered', shipped_at = paid_at + interval '2 days', delivered_at = now() - interval '5 days', delivery_confirmed_by = 'buyer'
 WHERE id = 'eeeeeeee-1000-0000-0000-000000000001';
UPDATE orders SET status = 'delivered', shipped_at = paid_at + interval '8 days', delivered_at = now() - interval '4 days', delivery_confirmed_by = 'auto'
 WHERE id = 'eeeeeeee-1000-0000-0000-000000000002';
UPDATE orders SET status = 'shipped', order_type = 'scheduled', due_at = now() + interval '3 days', shipped_at = now() - interval '1 day'
 WHERE id = 'eeeeeeee-1000-0000-0000-000000000003';
UPDATE orders SET status = 'delivered', shipped_at = paid_at + interval '1 day', delivered_at = now() - interval '200 days', delivery_confirmed_by = 'buyer'
 WHERE id = 'eeeeeeee-1000-0000-0000-000000000004';

INSERT INTO wallet_transactions (user_id, type, amount, ref_order_id) VALUES
  ('eeeeeeee-0000-0000-0000-000000000002', 'earn', 700, 'eeeeeeee-1000-0000-0000-000000000001'),
  ('eeeeeeee-0000-0000-0000-000000000003', 'earn', 100, 'eeeeeeee-1000-0000-0000-000000000001'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'earn', 400, 'eeeeeeee-1000-0000-0000-000000000002'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'earn', 5000, 'eeeeeeee-1000-0000-0000-000000000004'), -- pencere dışı sipariş
  ('eeeeeeee-0000-0000-0000-000000000002', 'spend', 50, 'eeeeeeee-1000-0000-0000-000000000001');  -- kazanç değil

-- yazıcı işleri: biri ship_by'dan önce, biri sonra; biri failed (sayılmaz)
INSERT INTO print_jobs (order_id, printer_id, status, claimed_at, shipped_at, ship_by) VALUES
  ('eeeeeeee-1000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000002', 'done', now() - interval '19 days', now() - interval '18 days', now() - interval '17 days'),
  ('eeeeeeee-1000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000002', 'done', now() - interval '29 days', now() - interval '22 days', now() - interval '25 days'),
  ('eeeeeeee-1000-0000-0000-000000000003', 'eeeeeeee-0000-0000-0000-000000000002', 'failed', now() - interval '9 days', NULL, NULL);

INSERT INTO order_disputes (order_id, buyer_id, reason, description) VALUES
  ('eeeeeeee-1000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000001', 'quality', 'katmanlar ayrılmış durumda');

DO $$
DECLARE m JSONB := admin_marketplace_metrics(90);
        p JSONB;
BEGIN
  ASSERT (m->>'delivered_orders')::int = 2, 'pencerede 2 teslim: ' || m::text;
  ASSERT (m->>'delivered_gmv')::numeric = 1500, 'teslim GMV 1500: ' || m::text;
  ASSERT (m->>'payouts')::numeric = 1200, 'dağıtılan kazanç 1200 (spend ve pencere dışı hariç): ' || m::text;
  ASSERT (m->>'platform_net')::numeric = 300, 'platform payı 300: ' || m::text;
  ASSERT (m->>'take_rate')::numeric = 0.2, 'take rate 0.2: ' || m::text;
  ASSERT (m->>'auto_confirmed')::int = 1 AND (m->>'buyer_confirmed')::int = 1, 'onay 1/1: ' || m::text;
  ASSERT (m->>'shipped_orders')::int = 3, 'pencerede 3 kargo: ' || m::text;
  ASSERT (m->>'on_time_orders')::int = 2, 'zamanında 2 (standart 2 gün + tarihli): ' || m::text;
  ASSERT (m->>'disputed_orders')::int = 1 AND (m->>'open_disputes')::int = 1, 'sorun 1/1: ' || m::text;
  ASSERT jsonb_array_length(m->'printers') = 1, 'bir yazıcı: ' || m::text;
  p := m->'printers'->0;
  ASSERT p->>'name' = 'Yazıcı Ali', 'yazıcı adı: ' || p::text;
  ASSERT (p->>'jobs')::int = 2 AND (p->>'with_target')::int = 2 AND (p->>'on_time')::int = 1, 'yazıcı 2 iş / 1 zamanında: ' || p::text;
  ASSERT (p->>'avg_hours_to_ship')::numeric = 96, 'ortalama (24+168)/2 = 96 saat: ' || p::text;

  -- 365 günlük pencere eski teslimi de kapsar
  m := admin_marketplace_metrics(365);
  ASSERT (m->>'delivered_orders')::int = 3 AND (m->>'payouts')::numeric = 6200, '365 gün: ' || m::text;

  ASSERT NOT has_function_privilege('authenticated', 'admin_marketplace_metrics(int)', 'EXECUTE'), 'kullanıcı çağıramamalı';
  ASSERT NOT has_function_privilege('anon', 'admin_marketplace_metrics(int)', 'EXECUTE'), 'anon çağıramamalı';
END $$;

ROLLBACK;

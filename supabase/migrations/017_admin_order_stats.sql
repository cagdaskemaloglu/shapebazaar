-- ============================================================
-- 017 — Admin özet metrikleri (TÜM siparişlerden, veritabanında)
-- ============================================================
-- Sorun: admin panelindeki "toplam gelir / sipariş / ortalama" son 50 siparişten ve ödenmemiş/iptal
-- siparişler dahil hesaplanıyordu → yanlış rapor.
-- Çözüm: `admin_order_stats()` tüm tablodan hesaplar. Tanımlar:
--   ödenmiş sipariş = paid_at dolu;  GMV = ödenmiş ve iptal/iade EDİLMEMİŞ siparişlerin total_amount toplamı.
-- Yatırımcı metriklerinin başlangıcı (docs/STARTUP-PLANI.md §2): son 30 gün GMV, tekrar eden alıcı oranı.
-- Yalnız service_role çağırır (admin API'si `requireAdmin()` arkasında).
-- DEPLOY SIRASI: ÖNCE bu migration, SONRA kod. İdempotent.

CREATE OR REPLACE FUNCTION admin_order_stats()
RETURNS JSONB LANGUAGE sql STABLE AS $$
  WITH paid AS (
    SELECT id, buyer_id, total_amount, paid_at, status
      FROM orders
     WHERE paid_at IS NOT NULL
  ), kept AS (
    SELECT * FROM paid WHERE status NOT IN ('cancelled', 'refunded')
  ), per_buyer AS (
    SELECT buyer_id, count(*) AS n FROM kept WHERE buyer_id IS NOT NULL GROUP BY buyer_id
  )
  SELECT jsonb_build_object(
    'paid_orders',      (SELECT count(*) FROM kept),
    'gmv',              (SELECT COALESCE(sum(total_amount), 0) FROM kept),
    'avg_order',        (SELECT COALESCE(round(avg(total_amount), 2), 0) FROM kept),
    'refunded_orders',  (SELECT count(*) FROM paid WHERE status IN ('cancelled', 'refunded')),
    'refunded_amount',  (SELECT COALESCE(sum(total_amount), 0) FROM paid WHERE status IN ('cancelled', 'refunded')),
    'paid_orders_30d',  (SELECT count(*) FROM kept WHERE paid_at >= now() - interval '30 days'),
    'gmv_30d',          (SELECT COALESCE(sum(total_amount), 0) FROM kept WHERE paid_at >= now() - interval '30 days'),
    'paying_buyers',    (SELECT count(*) FROM per_buyer),
    'repeat_buyers',    (SELECT count(*) FROM per_buyer WHERE n >= 2),
    'all_orders',       (SELECT count(*) FROM orders),
    'status_counts',    (SELECT COALESCE(jsonb_object_agg(status, n), '{}'::jsonb)
                           FROM (SELECT status, count(*) AS n FROM orders GROUP BY status) s)
  )
$$;

REVOKE ALL ON FUNCTION admin_order_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION admin_order_stats() TO service_role;

NOTIFY pgrst, 'reload schema';

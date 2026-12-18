-- ============================================================
-- 026 — Pazaryeri metrikleri (yatırımcı / operasyon)
-- ============================================================
-- `admin_marketplace_metrics(p_days)` son N günü (varsayılan 90) TÜM veriden hesaplar:
--   • delivered_gmv  — dönemde teslim edilen siparişlerin toplamı (teslim zamanı: delivered_at, yoksa updated_at)
--   • payouts        — bu siparişler için cüzdanlara yazılan kazançlar (wallet_transactions 'earn', ref_order_id)
--   • platform_net   — delivered_gmv − payouts (kargo yazıcıya geçtiği için platform payı kargosuz kalır)
--   • take_rate      — platform_net / delivered_gmv
--   • on_time        — dönemde kargolanan siparişlerden vaadinde kargolananlar: standart → ödemeden 5 gün
--                      içinde (lib/delays.ts STANDARD_SHIP_DAYS), tarihli → due_at'ten önce
--   • auto/buyer     — teslim onayının kimden geldiği (024)
--   • disputes       — dönemde sorun bildirilen sipariş sayısı + şu an açık bildirim
--   • printers       — yazıcı başına (dönemde kargolanan işler): iş sayısı, üstlenmeden kargoya ortalama saat,
--                      ship_by'ı olan işlerde zamanında oranı
-- Yalnız service_role (admin API'si `requireAdmin()` arkasında). 024'e bağlı (shipped_at, order_disputes).
-- DEPLOY SIRASI: 024'ten SONRA, koddan ÖNCE. İdempotent.

CREATE OR REPLACE FUNCTION admin_marketplace_metrics(p_days INT DEFAULT 90)
RETURNS JSONB LANGUAGE sql STABLE AS $$
  WITH win AS (
    SELECT now() - make_interval(days => greatest(1, least(coalesce(p_days, 90), 3650))) AS since,
           greatest(1, least(coalesce(p_days, 90), 3650)) AS days
  ), delivered AS (
    SELECT o.id, o.total_amount, o.delivery_confirmed_by
      FROM orders o, win
     WHERE o.status = 'delivered' AND coalesce(o.delivered_at, o.updated_at) >= win.since
  ), payouts AS (
    SELECT coalesce(sum(w.amount), 0) AS total
      FROM wallet_transactions w JOIN delivered d ON d.id = w.ref_order_id
     WHERE w.type = 'earn'
  ), shipped AS (
    SELECT o.order_type, o.paid_at, o.due_at, o.shipped_at
      FROM orders o, win
     WHERE o.shipped_at >= win.since AND o.paid_at IS NOT NULL
       AND o.status NOT IN ('cancelled', 'refunded')
  ), jobs AS (
    SELECT j.printer_id, j.claimed_at, j.shipped_at, j.ship_by
      FROM print_jobs j, win
     WHERE j.printer_id IS NOT NULL AND j.status = 'done' AND j.shipped_at >= win.since
  ), totals AS (
    SELECT (SELECT coalesce(sum(total_amount), 0) FROM delivered) AS gmv, (SELECT total FROM payouts) AS paid
  )
  SELECT jsonb_build_object(
    'days',             (SELECT days FROM win),
    'delivered_orders', (SELECT count(*) FROM delivered),
    'delivered_gmv',    (SELECT gmv FROM totals),
    'payouts',          (SELECT paid FROM totals),
    'platform_net',     (SELECT gmv - paid FROM totals),
    'take_rate',        (SELECT CASE WHEN gmv > 0 THEN round((gmv - paid) / gmv, 4) END FROM totals),
    'auto_confirmed',   (SELECT count(*) FROM delivered WHERE delivery_confirmed_by = 'auto'),
    'buyer_confirmed',  (SELECT count(*) FROM delivered WHERE delivery_confirmed_by = 'buyer'),
    'shipped_orders',   (SELECT count(*) FROM shipped),
    'on_time_orders',   (SELECT count(*) FROM shipped
                          WHERE (order_type = 'scheduled' AND due_at IS NOT NULL AND shipped_at <= due_at)
                             OR (coalesce(order_type, 'standard') <> 'scheduled' AND shipped_at <= paid_at + interval '5 days')),
    'disputed_orders',  (SELECT count(DISTINCT d.order_id) FROM order_disputes d, win WHERE d.created_at >= win.since),
    'open_disputes',    (SELECT count(*) FROM order_disputes WHERE status = 'open'),
    'printers',         (SELECT coalesce(jsonb_agg(x ORDER BY x.jobs DESC), '[]'::jsonb) FROM (
                           SELECT j.printer_id,
                                  coalesce(p.full_name, '—') AS name,
                                  count(*) AS jobs,
                                  round((avg(extract(epoch FROM (j.shipped_at - j.claimed_at))) / 3600)::numeric, 1) AS avg_hours_to_ship,
                                  count(*) FILTER (WHERE j.ship_by IS NOT NULL) AS with_target,
                                  count(*) FILTER (WHERE j.ship_by IS NOT NULL AND j.shipped_at <= j.ship_by) AS on_time
                             FROM jobs j LEFT JOIN profiles p ON p.id = j.printer_id
                            GROUP BY j.printer_id, p.full_name
                            ORDER BY count(*) DESC
                            LIMIT 20) x)
  )
$$;

REVOKE ALL ON FUNCTION admin_marketplace_metrics(INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION admin_marketplace_metrics(INT) TO service_role;

NOTIFY pgrst, 'reload schema';

-- ============================================================
-- 025 — Gecikme bildirimi kaydı
-- ============================================================
-- Günlük cron (`api/cron/delay-monitor`) geciken siparişleri bulur: standart siparişte ödemeden 5 gün sonra
-- hâlâ kargoya verilmemiş; teslim tarihli siparişte bir partinin `ship_by`'ı ya da siparişin `due_at`'i geçmiş.
-- Alıcıya ön bilgilendirme formu 5. maddesi gereği BİR KEZ bilgi e-postası gider; `delay_notified_at` bunu
-- tekilleştirir (koşullu güncelleme: yalnız NULL iken yazılır → tekrar çalışma / eşzamanlılık çift e-posta atmaz).
-- DEPLOY SIRASI: ÖNCE bu migration, SONRA kod. İdempotent.

ALTER TABLE orders ADD COLUMN IF NOT EXISTS delay_notified_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS orders_open_paid_idx ON orders(paid_at) WHERE status IN ('paid', 'in_print');

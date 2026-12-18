-- 027: düzeltme yalnız fark tam 71,85 iken ve bir kez yazılır; bakiye değişmez.
\set ON_ERROR_STOP 1
BEGIN;
INSERT INTO auth.users (id, email) VALUES ('0eaf36d4-f28f-4ae6-b704-c03c3e408776', 'admin@test');
INSERT INTO profiles (id) VALUES ('0eaf36d4-f28f-4ae6-b704-c03c3e408776') ON CONFLICT DO NOTHING;
UPDATE profiles SET wallet_balance = 202.22 WHERE id = '0eaf36d4-f28f-4ae6-b704-c03c3e408776';
INSERT INTO wallet_transactions (user_id, type, amount) VALUES
  ('0eaf36d4-f28f-4ae6-b704-c03c3e408776', 'earn', 39),
  ('0eaf36d4-f28f-4ae6-b704-c03c3e408776', 'earn', 34.88),
  ('0eaf36d4-f28f-4ae6-b704-c03c3e408776', 'earn', 56.49);

\ir ../migrations/027_reconcile_admin_test_wallet.sql
\ir ../migrations/027_reconcile_admin_test_wallet.sql

DO $$
BEGIN
  ASSERT (SELECT count(*) FROM wallet_transactions WHERE payout_key = 'reconcile-2026-12-18') = 1, 'düzeltme bir kez yazılmalı';
  ASSERT (SELECT wallet_balance FROM profiles WHERE id = '0eaf36d4-f28f-4ae6-b704-c03c3e408776') = 202.22, 'bakiye değişmemeli';
  ASSERT (SELECT p.wallet_balance - SUM(CASE WHEN w.type = 'spend' THEN -w.amount ELSE w.amount END)
            FROM profiles p JOIN wallet_transactions w ON w.user_id = p.id
           WHERE p.id = '0eaf36d4-f28f-4ae6-b704-c03c3e408776' GROUP BY p.wallet_balance) = 0, 'mutabakat 0 olmalı';
END $$;

-- fark farklıysa (ör. bakiye sonradan değişti) hiçbir şey yazılmaz
DELETE FROM wallet_transactions WHERE payout_key = 'reconcile-2026-12-18';
UPDATE profiles SET wallet_balance = 300 WHERE id = '0eaf36d4-f28f-4ae6-b704-c03c3e408776';
\ir ../migrations/027_reconcile_admin_test_wallet.sql
DO $$ BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM wallet_transactions WHERE payout_key = 'reconcile-2026-12-18'), 'fark 71,85 değilken yazılmamalı';
END $$;
ROLLBACK;

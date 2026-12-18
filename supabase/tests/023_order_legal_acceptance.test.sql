-- 023: sözleşme onayı kolonları; sürüm ve zaman birlikte dolu ya da birlikte boş.
\set ON_ERROR_STOP 1
BEGIN;
\ir ../migrations/023_order_legal_acceptance.sql
DO $$
DECLARE b UUID := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email) VALUES (b, 'l@test');
  INSERT INTO orders (buyer_id, status, model_price, total_amount) VALUES (b, 'pending', 10, 10);               -- eski sipariş: ikisi de boş
  INSERT INTO orders (buyer_id, status, model_price, total_amount, legal_version, legal_accepted_at)
    VALUES (b, 'pending', 10, 10, '2026-12-18', now());
  BEGIN
    INSERT INTO orders (buyer_id, status, model_price, total_amount, legal_version) VALUES (b, 'pending', 10, 10, '2026-12-18');
    RAISE EXCEPTION 'zamansız sürüm reddedilmeliydi';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO orders (buyer_id, status, model_price, total_amount, legal_accepted_at) VALUES (b, 'pending', 10, 10, now());
    RAISE EXCEPTION 'sürümsüz zaman reddedilmeliydi';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
ROLLBACK;

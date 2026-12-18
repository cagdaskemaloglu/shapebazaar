-- 020: kurumsal fatura kolonları; eksik/biçimsiz kurumsal bilgi reddedilir, mevcut siparişler bireysel.
\set ON_ERROR_STOP 1
BEGIN;
INSERT INTO auth.users (id, email) VALUES ('eeeeeeee-0000-0000-0000-000000000001', 'b@test');
DO $$
DECLARE ok BOOLEAN;
BEGIN
  INSERT INTO orders (buyer_id, status, model_price, total_amount)
  VALUES ('eeeeeeee-0000-0000-0000-000000000001', 'pending', 0, 10);
  ASSERT (SELECT billing_type FROM orders WHERE buyer_id = 'eeeeeeee-0000-0000-0000-000000000001' LIMIT 1) = 'individual', 'varsayılan bireysel';

  INSERT INTO orders (buyer_id, status, model_price, total_amount, billing_type, billing_company, billing_tax_id, billing_tax_office)
  VALUES ('eeeeeeee-0000-0000-0000-000000000001', 'pending', 0, 10, 'corporate', 'Acme Ltd', '1234567890', 'Kadıköy');

  BEGIN
    INSERT INTO orders (buyer_id, status, model_price, total_amount, billing_type, billing_company)
    VALUES ('eeeeeeee-0000-0000-0000-000000000001', 'pending', 0, 10, 'corporate', 'Acme Ltd');
    ok := true;
  EXCEPTION WHEN check_violation THEN ok := false; END;
  ASSERT NOT ok, 'eksik kurumsal bilgi reddedilmeli';

  BEGIN
    INSERT INTO orders (buyer_id, status, model_price, total_amount, billing_type, billing_company, billing_tax_id, billing_tax_office)
    VALUES ('eeeeeeee-0000-0000-0000-000000000001', 'pending', 0, 10, 'corporate', 'Acme', '12AB', 'Konak');
    ok := true;
  EXCEPTION WHEN check_violation THEN ok := false; END;
  ASSERT NOT ok, 'biçimsiz vergi no reddedilmeli';
END $$;
ROLLBACK;

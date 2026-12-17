-- ============================================================
-- 016 — Teslim onayı + kazanç dağıtımı TEK İŞLEMDE
-- ============================================================
-- Sorun: `api/orders/confirm-delivery` önce siparişi 'delivered' yapıyor, sonra her kazanç için
-- ayrı ayrı `wallet_transactions` INSERT + `increment_wallet` çağırıyordu. Arada bir hata/zaman aşımı
-- olursa sipariş 'delivered' kalıp kazancın bir kısmı hiç yazılmıyor (tekrar deneme yolu yok) ya da
-- hareket yazılıp bakiye artmıyordu (defter ≠ bakiye).
-- Çözüm: `payout_order_delivery()` durum geçişini ve TÜM kazançları tek işlemde yazar; biri bile
-- başarısız olursa hiçbiri yazılmaz ve sipariş 'shipped' kalır (alıcı tekrar deneyebilir).
-- Her kazanç satırı `payout_key` taşır; (sipariş, kullanıcı, anahtar) tekil → aynı kazanç iki kez yazılamaz.
-- Tutarlar sunucuda `packages/shared/src/pricing/earnings.ts` ile hesaplanır (istemciden gelmez).
--
-- DEPLOY SIRASI: ÖNCE bu migration, SONRA kod (yeni confirm-delivery bu fonksiyonu çağırır).
-- İdempotent.

ALTER TABLE wallet_transactions ADD COLUMN IF NOT EXISTS payout_key TEXT;

-- NULL payout_key'li eski satırlar etkilenmez (NULL'lar birbirinden farklı sayılır).
CREATE UNIQUE INDEX IF NOT EXISTS wallet_tx_delivery_payout_key
  ON wallet_transactions (ref_order_id, user_id, payout_key);

-- p_credits: [{ "user_id": uuid, "amount": numeric(>0), "description": text, "payout_key": text }, …]
-- Dönüş: { delivered: bool, credited: int } — delivered=false ise sipariş bu alıcının değil / 'shipped' değil.
CREATE OR REPLACE FUNCTION payout_order_delivery(p_order_id UUID, p_buyer_id UUID, p_credits JSONB)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  c        JSONB;
  v_user   UUID;
  v_amount NUMERIC;
  v_key    TEXT;
  v_tx     UUID;
  n        INT := 0;
BEGIN
  IF p_credits IS NULL OR jsonb_typeof(p_credits) <> 'array' THEN RAISE EXCEPTION 'INVALID_CREDITS'; END IF;

  -- Atomik geçiş: yalnız bu alıcının, hâlâ 'shipped' olan siparişi. Eşzamanlı ikinci çağrı burada 0 satır bulur.
  UPDATE orders SET status = 'delivered'
   WHERE id = p_order_id AND buyer_id = p_buyer_id AND status = 'shipped';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('delivered', false, 'credited', 0);
  END IF;

  FOR c IN SELECT * FROM jsonb_array_elements(p_credits) LOOP
    v_user   := (c->>'user_id')::uuid;
    v_amount := round((c->>'amount')::numeric, 2);
    v_key    := c->>'payout_key';
    IF v_user IS NULL OR v_key IS NULL OR v_key = '' THEN RAISE EXCEPTION 'INVALID_CREDIT'; END IF;
    IF v_amount IS NULL OR v_amount <= 0 THEN CONTINUE; END IF;

    v_tx := NULL;
    INSERT INTO wallet_transactions (user_id, type, amount, description, ref_order_id, payout_key)
         VALUES (v_user, 'earn', v_amount, c->>'description', p_order_id, v_key)
    ON CONFLICT (ref_order_id, user_id, payout_key) DO NOTHING
    RETURNING id INTO v_tx;

    -- Bakiye yalnız hareket GERÇEKTEN yazıldıysa artar (defter = bakiye).
    IF v_tx IS NOT NULL THEN
      UPDATE profiles SET wallet_balance = wallet_balance + v_amount WHERE id = v_user;
      IF NOT FOUND THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND %', v_user; END IF;
      n := n + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('delivered', true, 'credited', n);
END $$;

-- Mutabakat: bakiye ile hareketlerin işaretli toplamı (earn/refund/admin_adjustment +, spend −).
-- Fark çıkan kullanıcılar incelenmeli (geçmişteki atomik olmayan dağıtımlardan kalmış olabilir).
CREATE OR REPLACE FUNCTION wallet_reconciliation()
RETURNS TABLE (user_id UUID, wallet_balance NUMERIC, hareket_toplami NUMERIC)
LANGUAGE sql STABLE AS $$
  SELECT p.id,
         p.wallet_balance,
         COALESCE(SUM(CASE WHEN t.type = 'spend' THEN -t.amount ELSE t.amount END), 0)
    FROM profiles p
    LEFT JOIN wallet_transactions t ON t.user_id = p.id
   GROUP BY p.id, p.wallet_balance
$$;

REVOKE ALL ON FUNCTION payout_order_delivery(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION wallet_reconciliation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION payout_order_delivery(UUID, UUID, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION wallet_reconciliation() TO service_role;

NOTIFY pgrst, 'reload schema';

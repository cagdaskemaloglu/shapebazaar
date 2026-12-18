-- ============================================================
-- 027 — Admin test hesabındaki kayıtsız 71,85 ₺'yi deftere işle (veri düzeltmesi)
-- ============================================================
-- `wallet_reconciliation()` (016) yalnız bir hesapta fark gösteriyordu: admin test hesabı 0eaf36d4…,
-- bakiye 202,22 ₺, hareketlerin toplamı 130,37 ₺ (Ekim 2026'daki üç test siparişinin yazıcı kazancı).
-- Fazla 71,85 ₺, 016 öncesi kodun hareket yazmadan bakiyeye eklediği bir test kredisi; kaynağı kesin
-- bulunamadı. Para hareket ettirilmez: bakiye aynı kalır, fark açıklamalı bir `admin_adjustment` hareketiyle
-- deftere işlenir → mutabakat 0. Geri almak için bu hareketi silmek yeter.
-- Koruma: yalnız bu hesap, yalnız fark TAM 71,85 iken ve düzeltme daha önce yazılmamışsa çalışır
-- (başka ortamda/tekrar çalıştırmada hiçbir şey yapmaz). Kod bağımlılığı yok, sıra serbest.

INSERT INTO wallet_transactions (user_id, type, amount, description, payout_key)
SELECT p.id, 'admin_adjustment', 71.85,
       'Mutabakat düzeltmesi: 016 öncesi kayıtsız test kredisi (bakiye değişmedi)',
       'reconcile-2026-12-18'
  FROM profiles p
 WHERE p.id = '0eaf36d4-f28f-4ae6-b704-c03c3e408776'
   AND NOT EXISTS (SELECT 1 FROM wallet_transactions w
                    WHERE w.user_id = p.id AND w.payout_key = 'reconcile-2026-12-18')
   AND p.wallet_balance - (SELECT COALESCE(SUM(CASE WHEN w.type = 'spend' THEN -w.amount ELSE w.amount END), 0)
                             FROM wallet_transactions w WHERE w.user_id = p.id) = 71.85;

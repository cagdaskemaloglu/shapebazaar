-- ============================================================
-- Güvenlik denetimi (SADECE OKUR). Supabase SQL Editor'da, UYGULAMANIN bağlandığı projede çalıştır.
-- Editör yalnızca SON sorgunun sonucunu gösterir → iki sorguyu AYRI AYRI çalıştır.
-- 010 uygulanmadan ÖNCE çalıştırırsan açıkları (ok = false) görürsün, SONRA hepsi true olmalı.
-- ============================================================

-- SORGU 1: Korumalar yerinde mi? (ok = false → açık / eksik; ok = NULL → kontrol edilen nesne yok)
SELECT 'increment_wallet: anon/authenticated ÇAĞIRAMAZ' AS kontrol,
       CASE WHEN to_regprocedure('increment_wallet(uuid,numeric)') IS NULL THEN NULL
            ELSE NOT has_function_privilege('anon', 'increment_wallet(uuid,numeric)', 'EXECUTE')
             AND NOT has_function_privilege('authenticated', 'increment_wallet(uuid,numeric)', 'EXECUTE') END AS ok
UNION ALL SELECT 'request_withdrawal: kullanıcılar çağıramaz',
       CASE WHEN to_regprocedure('request_withdrawal(uuid,numeric,text,text,numeric)') IS NULL THEN NULL
            ELSE NOT has_function_privilege('anon', 'request_withdrawal(uuid,numeric,text,text,numeric)', 'EXECUTE')
             AND NOT has_function_privilege('authenticated', 'request_withdrawal(uuid,numeric,text,text,numeric)', 'EXECUTE') END
UNION ALL SELECT 'resolve_withdrawal: kullanıcılar çağıramaz',
       CASE WHEN to_regprocedure('resolve_withdrawal(uuid,text,text)') IS NULL THEN NULL
            ELSE NOT has_function_privilege('anon', 'resolve_withdrawal(uuid,text,text)', 'EXECUTE')
             AND NOT has_function_privilege('authenticated', 'resolve_withdrawal(uuid,text,text)', 'EXECUTE') END
UNION ALL SELECT 'account_deletion_prepare: kullanıcılar çağıramaz',
       CASE WHEN to_regprocedure('account_deletion_prepare(uuid,integer)') IS NULL THEN NULL
            ELSE NOT has_function_privilege('anon', 'account_deletion_prepare(uuid,integer)', 'EXECUTE')
             AND NOT has_function_privilege('authenticated', 'account_deletion_prepare(uuid,integer)', 'EXECUTE') END
UNION ALL SELECT 'profiles: rol/bakiye/partner koruma tetikleyicisi',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_profile_columns' AND NOT tgisinternal)
UNION ALL SELECT 'models: yayın/sayaç/vitrin koruma tetikleyicisi',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_model_columns' AND NOT tgisinternal)
UNION ALL SELECT 'model_ratings: puan taşıma koruma tetikleyicisi',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_rating_columns' AND NOT tgisinternal)
UNION ALL SELECT 'withdrawal_requests: kullanıcı doğrudan INSERT edemez',
       NOT has_table_privilege('authenticated', 'public.withdrawal_requests', 'INSERT')
       AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'withdrawal_requests' AND policyname = 'withdrawals_own_insert')
UNION ALL SELECT 'orders: kullanıcı INSERT/UPDATE politikası yok (007)',
       NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'orders' AND cmd IN ('INSERT', 'UPDATE'))
UNION ALL SELECT 'print_jobs: tablo var (008)', to_regclass('public.print_jobs') IS NOT NULL
UNION ALL SELECT 'order_items: kullanıcı INSERT politikası yok (011)',
       NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'order_items' AND cmd = 'INSERT')
UNION ALL SELECT 'print_jobs: kullanıcı INSERT politikası yok (011)',
       NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'print_jobs' AND cmd = 'INSERT')
UNION ALL SELECT 'profiles.phone: anon/authenticated OKUYAMAZ (012)',
       NOT has_column_privilege('anon', 'public.profiles', 'phone', 'SELECT')
       AND NOT has_column_privilege('authenticated', 'public.profiles', 'phone', 'SELECT')
UNION ALL SELECT 'profiles.wallet_balance: anon/authenticated OKUYAMAZ (012)',
       NOT has_column_privilege('anon', 'public.profiles', 'wallet_balance', 'SELECT')
       AND NOT has_column_privilege('authenticated', 'public.profiles', 'wallet_balance', 'SELECT')
UNION ALL SELECT 'my_profile_private(): authenticated çağırabilir, anon çağıramaz (012)',
       CASE WHEN to_regprocedure('my_profile_private()') IS NULL THEN NULL
            ELSE has_function_privilege('authenticated', 'my_profile_private()', 'EXECUTE')
             AND NOT has_function_privilege('anon', 'my_profile_private()', 'EXECUTE') END
UNION ALL SELECT 'order_items: 013 adet kolonu var; authenticated INSERT/UPDATE/DELETE yapamaz (011+013)',
       EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'order_items' AND column_name = 'quantity')
       AND NOT has_table_privilege('authenticated', 'public.order_items', 'INSERT')
       AND NOT has_table_privilege('authenticated', 'public.order_items', 'UPDATE')
       AND NOT has_table_privilege('authenticated', 'public.order_items', 'DELETE')
UNION ALL SELECT 'printer_profiles: 014 RLS açık; authenticated yalnız SELECT yapabilir',
       EXISTS (SELECT 1 FROM pg_class WHERE oid = 'public.printer_profiles'::regclass AND relrowsecurity)
       AND has_table_privilege('authenticated', 'public.printer_profiles', 'SELECT')
       AND NOT has_table_privilege('authenticated', 'public.printer_profiles', 'INSERT')
       AND NOT has_table_privilege('authenticated', 'public.printer_profiles', 'UPDATE')
       AND NOT has_table_privilege('authenticated', 'public.printer_profiles', 'DELETE')
       AND NOT has_table_privilege('anon', 'public.printer_profiles', 'SELECT');

-- SORGU 2: Hassas tablolardaki TÜM politikalar (elle eklenmiş / beklenmedik politika var mı diye gözle)
SELECT tablename, policyname, cmd, qual AS using_ifadesi, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('profiles', 'models', 'model_ratings', 'withdrawal_requests', 'wallet_transactions',
                    'orders', 'order_items', 'print_jobs', 'print_photos', 'addresses')
ORDER BY tablename, cmd, policyname;

-- SORGU 3: profiles'ta anon anahtarıyla HERKESİN okuyabildiği kolonlar (012 sonrası).
-- Listede kişisel/hassas görünen bir kolon varsa (telefon, e-posta, IBAN, TC no…) 012'deki `deny` listesine ekle.
SELECT column_name AS herkese_acik_kolon
FROM information_schema.column_privileges
WHERE table_schema = 'public' AND table_name = 'profiles' AND grantee = 'anon' AND privilege_type = 'SELECT'
ORDER BY column_name;

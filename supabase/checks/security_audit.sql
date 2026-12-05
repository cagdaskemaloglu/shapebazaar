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
UNION ALL SELECT 'order_items.quantity var (013)',
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'order_items' AND column_name = 'quantity')
UNION ALL SELECT 'models geometri kolonları + koruma (014)',
       (SELECT count(*) FROM information_schema.columns WHERE table_name = 'models'
         AND column_name IN ('bbox_x_mm','bbox_y_mm','bbox_z_mm','volume_cm3','est_weight_grams','geometry_status','geometry_error','geometry_computed_at')) = 8
UNION ALL SELECT 'printer_machines: tablo + koruma tetikleyicisi (014)',
       to_regclass('public.printer_machines') IS NOT NULL
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_printer_machine_columns' AND NOT tgisinternal)
UNION ALL SELECT 'print_jobs: UNIQUE(order_id,batch_no), order_id tek başına UNIQUE değil (015)',
       EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'print_jobs_order_batch_key')
       AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = 'print_jobs'::regclass AND i.indisunique AND NOT i.indisprimary
                       AND i.indkey::int2[] = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'print_jobs'::regclass AND attname = 'order_id')]::int2[])
UNION ALL SELECT 'print_jobs: yazıcı durum geçişi koruması (015)',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_print_job_transitions' AND NOT tgisinternal)
UNION ALL SELECT 'orders: teslim tarihli sipariş kolonları (015)',
       (SELECT count(*) FROM information_schema.columns WHERE table_name = 'orders'
         AND column_name IN ('order_type','delivery_days','due_at','rush_rate','parcels','plan')) = 6;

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

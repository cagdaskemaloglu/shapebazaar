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
         AND column_name IN ('order_type','delivery_days','due_at','rush_rate','parcels','plan')) = 6
UNION ALL SELECT 'storage: model-files bucket PRIVATE (018)',
       EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'model-files' AND public = false)
UNION ALL SELECT 'storage: model-files için anon SELECT politikası yok (018)',
       NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd IN ('SELECT', 'ALL')
                   AND (qual ILIKE '%model-files%' OR qual IS NULL) AND (roles @> ARRAY['anon']::name[] OR roles @> ARRAY['public']::name[])
                   AND qual NOT ILIKE '%auth.uid()%' AND qual NOT ILIKE '%auth.role()%')
UNION ALL SELECT 'wallet_transactions: teslim kazancı tekil indeksi + payout_order_delivery() (016)',
       EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'wallet_tx_delivery_payout_key')
       AND to_regprocedure('payout_order_delivery(uuid,uuid,jsonb)') IS NOT NULL
       AND NOT has_function_privilege('anon', 'payout_order_delivery(uuid,uuid,jsonb)', 'EXECUTE')
       AND NOT has_function_privilege('authenticated', 'payout_order_delivery(uuid,uuid,jsonb)', 'EXECUTE')
UNION ALL SELECT 'admin_order_stats(): kullanıcılar çağıramaz (017)',
       CASE WHEN to_regprocedure('admin_order_stats()') IS NULL THEN NULL
            ELSE NOT has_function_privilege('anon', 'admin_order_stats()', 'EXECUTE')
             AND NOT has_function_privilege('authenticated', 'admin_order_stats()', 'EXECUTE') END
UNION ALL SELECT 'admin_marketplace_metrics(): kullanıcılar çağıramaz (026)',
       CASE WHEN to_regprocedure('admin_marketplace_metrics(integer)') IS NULL THEN NULL
            ELSE NOT has_function_privilege('anon', 'admin_marketplace_metrics(integer)', 'EXECUTE')
             AND NOT has_function_privilege('authenticated', 'admin_marketplace_metrics(integer)', 'EXECUTE') END
UNION ALL SELECT 'takedown_requests: RLS açık, kullanıcılar okuyamaz/yazamaz; resolve_takedown() yalnız service-role (019)',
       CASE WHEN to_regclass('public.takedown_requests') IS NULL THEN NULL
            ELSE (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.takedown_requests'))
             AND NOT has_table_privilege('anon', 'public.takedown_requests', 'SELECT,INSERT,UPDATE,DELETE')
             AND NOT has_table_privilege('authenticated', 'public.takedown_requests', 'SELECT,INSERT,UPDATE,DELETE')
             AND NOT has_function_privilege('authenticated', 'resolve_takedown(uuid,text,text,uuid)', 'EXECUTE') END
UNION ALL SELECT 'models: yüklemede hak beyanı tetikleyicisi var (019)',
       CASE WHEN to_regclass('public.takedown_requests') IS NULL THEN NULL
            ELSE EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_model_rights' AND NOT tgisinternal) END
UNION ALL SELECT 'print_jobs: tarayıcı UPDATE edemez — yetki ve UPDATE/ALL politikası yok (021)',
       NOT has_any_column_privilege('anon', 'public.print_jobs', 'UPDATE')
       AND NOT has_any_column_privilege('authenticated', 'public.print_jobs', 'UPDATE')
       AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'print_jobs' AND cmd IN ('UPDATE', 'ALL'))
UNION ALL SELECT 'model-files: yükleme yalnız kendi klasörüne — klasör şartsız INSERT/ALL politikası yok (022)',
       NOT EXISTS (SELECT 1 FROM pg_policies
                    WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd IN ('INSERT', 'ALL')
                      AND coalesce(with_check, qual, '') LIKE '%model-files%'
                      AND coalesce(with_check, qual, '') NOT LIKE '%foldername%')
UNION ALL SELECT 'order_disputes: RLS açık, kullanıcı yazamaz, anon okuyamaz; dispute-photos özel (024)',
       CASE WHEN to_regclass('public.order_disputes') IS NULL THEN NULL
            ELSE (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.order_disputes'))
             AND NOT has_table_privilege('authenticated', 'public.order_disputes', 'INSERT,UPDATE,DELETE')
             AND NOT has_table_privilege('anon', 'public.order_disputes', 'SELECT,INSERT,UPDATE,DELETE')
             AND coalesce((SELECT NOT public FROM storage.buckets WHERE id = 'dispute-photos'), false) END;

-- SORGU 2: Hassas tablolardaki TÜM politikalar (elle eklenmiş / beklenmedik politika var mı diye gözle)
SELECT tablename, policyname, cmd, qual AS using_ifadesi, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('profiles', 'models', 'model_ratings', 'withdrawal_requests', 'wallet_transactions',
                    'orders', 'order_items', 'print_jobs', 'print_photos', 'addresses', 'takedown_requests')
ORDER BY tablename, cmd, policyname;

-- SORGU 3: profiles'ta anon anahtarıyla HERKESİN okuyabildiği kolonlar (012 sonrası).
-- Listede kişisel/hassas görünen bir kolon varsa (telefon, e-posta, IBAN, TC no…) 012'deki `deny` listesine ekle.
SELECT column_name AS herkese_acik_kolon
FROM information_schema.column_privileges
WHERE table_schema = 'public' AND table_name = 'profiles' AND grantee = 'anon' AND privilege_type = 'SELECT'
ORDER BY column_name;

-- SORGU 4: storage.objects üzerindeki TÜM politikalar (model-files'ı herkese açan elle eklenmiş politika var mı?)
-- model-files için yalnız sahibine (auth.uid() = klasör) okuma/yazma/silme beklenir.
SELECT policyname, cmd, roles, qual AS using_ifadesi, with_check
FROM pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects'
ORDER BY policyname;

-- SORGU 5: cüzdan mutabakatı — bakiye ile hareketlerin toplamı tutmayan kullanıcılar (boş liste beklenir; 016)
SELECT user_id, wallet_balance, hareket_toplami, wallet_balance - hareket_toplami AS fark
FROM public.wallet_reconciliation()
WHERE wallet_balance <> hareket_toplami;

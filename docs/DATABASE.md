# Veritabanı — şema, yetki modeli, migration'lar

> Güncel: Ekim 2026. **Tek doğruluk kaynağı `supabase/migrations/`.** Canlı veritabanı geçmişte panelden elle büyütüldü; dosyalardan **sapmış olabilir** (ör. `orders` 28 kolon, `profiles.region`, `print_jobs.deadline` dosyalarda yoktu, `print_jobs` canlıda hiç yoktu). Şüphede `supabase/checks/security_audit.sql` çalıştır.
> **18 Aralık 2026:** canlıda 016–020 uygulandı (o güne dek 016–018 de eksikti). Proje: `shapeBazaar` (`qlngvvbdwqnaezretjbt`, ap-southeast-2); hesaptaki diğer proje (`ambiencebureau`) bu uygulamayla ilgisiz. Denetim SORGU 1 artık her migration aşamasında hatasız çalışır (`run.sh` bunu da sınar). SORGU 5 `wallet_reconciliation()` yalnız service-role'e açık → SQL Editor'da (postgres) çalıştır, salt-okunur rolde yetki hatası verir.

## 1. Tablolar (özet; tam tanım migration'larda)
| Tablo | Önemli kolonlar / notlar |
|---|---|
| `profiles` (auth.users ile 1-1) | `role` (buyer/designer/printer_partner/admin), `is_partner_approved`, `wallet_balance`*, `phone`*, `full_name`, `username` (UNIQUE), `avatar_url`, `bio`, `city`, `region`, `onboarding_done`, `shop_*` (yazıcı dükkânı). *İstemciden **okunamaz** (012) |
| `categories` | kategori adları (tr/en) |
| `models` | `designer_id`, `title`/`title_en`, `base_price`, `is_free`, `weight_grams`, `is_published` (admin onayı), `file_url` (özel bucket), `thumbnail_url`, `rotation_x/y/z` (radyan), sayaçlar (`print_count`, `view_count`, puan), `showcase_photo_id`/`showcase_photo_path`/`showcase_thumb_path` (vitrin; 008), kaynak beyanı (019): `source_type` (original/licensed/remix), `source_url`, `source_license` (NC/ND yok), `rights_declared_at` (sunucu saati; tarayıcıdan eklenen modelde zorunlu) |
| `model_images` | ek görseller (panelden oluşturulmuş; migration yok) |
| `model_ratings` | `user_id`, `model_id`, puan/yorum; ekleme için **satın alma şartı** (sipariş `shipped/delivered`) |
| `orders` | `buyer_id`, `status`, `total_amount`, `shipping_cost`, `platform_fee`, teslimat alanları (`recipient_name`, `address_line1`, `city`, `district`, `phone`), `payment_id` (= PayTR `merchant_oid`), `paid_at`, `tracking_number`, `cargo_company`, `buyer_region`, `cancel_reason`, `refund_pending`, `pii_scrub_at`, `pii_scrubbed_at`, fatura (020): `billing_type` (individual/corporate), `billing_company`, `billing_tax_id` (VKN/TCKN), `billing_tax_office` — yasal saklama gereği PII temizliğinde **silinmez**; mesafeli satış onayı (023): `legal_version` + `legal_accepted_at` (ikisi birlikte); teslim (024): `shipped_at`, `delivered_at` (durum değişince tetikleyici damgalar), `delivery_confirmed_by` (buyer/auto); `delay_notified_at` (025, gecikme e-postası bir kez) |
| `order_items` | `order_id`, `model_id` (model silinince NULL), `model_title`, `material`, `color_name/hex`, `scale_percent`, `infill`, `model_price` (tasarımcı kazancının dayanağı), `print_cost`, `item_total` |
| `print_jobs` | `order_id` + `batch_no` (UNIQUE birlikte, 015; standart sipariş tek iş, `batch_no`=0), `printer_id`, `status`, `region`, `claimed_at`, `printed_at`, `deadline`, `printer_notes`, **`photos_required`**; parti (015): `order_item_id`, `quantity`, `plates`, `offered_to`, `offer_expires_at`, `declined_by[]`, `ship_by`, `tracking_number`, `cargo_company`, `shipped_at` |
| `print_photos` | `order_item_id`, `print_job_id`, `model_id`, `printer_id`, `photo_path`, `thumb_path`, `status` (pending/approved), sipariş bilgisi kopyası (`material`, `color_name`, `scale_percent`) |
| `wallet_transactions` | `user_id`, `type` (`earn`/`spend`/`refund`/`admin_adjustment`), `amount` (pozitif), `description`, `ref_order_id` |
| `withdrawal_requests` | `user_id`, `amount`, `iban`, `full_name`, `status` (pending/approved/rejected/paid), `admin_note`, **`balance_held`** |
| `addresses` | kayıtlı adresler (kullanıcıya özel) |
| `takedown_requests` (019) | hak sahibi şikâyeti: `model_id`, `model_title`/`designer_id` kopyası, bildiren bilgileri, `reason`, `original_url`, `description`, `sworn`, `status` (open/removed/rejected), `admin_note`, `resolved_*`. **Yalnız service-role** (RLS açık, politika/yetki yok) |
| `order_disputes` (024) | alıcının sorun bildirimi: `order_id`, `buyer_id`, `reason` (damaged/wrong_item/quality/not_received/other), `description` (10–2000), `photo_paths[]` (≤4, `dispute-photos`), `status` (open/resolved/rejected), `admin_note`, `resolved_*`. Sipariş başına tek açık bildirim (kısmi tekil indeks). Alıcı yalnız **kendi** satırlarını okur; yazma yalnız service-role |
| `printer_machines` (014) | `printer_id`, `bed_x/y/z_mm`, `machine_count`, `materials[]`, `daily_hours`, `throughput_g_per_hour`, `is_active`, `verified` (yalnız admin). Toplu sipariş planlamasının kapasite kaynağı |

**Durumlar:** `orders.status`: `pending, paid, in_print, printed, shipped, delivered, cancelled, refunded`. `print_jobs.status`: `offered` (015, partinin planlanan yazıcıya teklifi), `available, claimed, printing, done, failed`. `orders.order_type`: `standard` | `scheduled` (015: `delivery_days`, `due_at`, `rush_rate`, `parcels`, `plan`). Ödemesi alınmış sipariş = `paid_at` dolu (mobil listeler yalnız bunları gösterir).

## 2. Yetki modeli (3 katman — hepsini birlikte düşün)
1. **RLS politikaları** (satır düzeyi).
2. **Kolon yetkileri** (`GRANT/REVOKE … (kolon)`): `profiles` SELECT'te `phone` ve `wallet_balance` kapalı. `print_jobs`'ta kullanıcının UPDATE yetkisi **yok** (021; önceden 008 `status, printer_id, claimed_at, deadline`'a izin veriyordu).
3. **Tetikleyiciler** (`current_user IN ('anon','authenticated')` ise korur; service-role/cron/SQL Editor serbest): rol/bakiye/partner onayı, model yayın/sayaç/vitrin/sahiplik, puan taşıma, model silme.
4. **Service-role** (Next.js API'leri): RLS'i aşar; hassas yazmaların tek yolu.

### Tablo bazında özet (kullanıcı rolleri için)
| Tablo | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| profiles | herkes (hassas kolonlar hariç) | — (`handle_new_user` tetikleyicisi) | kendisi (rol/bakiye/partner onayı korunur) | — |
| models | yayında=herkes; kendi; admin | kendi (yayında doğamaz) | kendi (yayına alamaz, sayaçlar/vitrin/sahiplik sabit) | kendi (aktif siparişi yoksa) |
| model_ratings | herkes | kendi + satın alma şartı | kendi (`user_id`/`model_id` sabit) | — |
| orders | **yalnız kendi** | **YOK** | **YOK** | YOK |
| order_items | alıcı (kendi siparişi), tasarımcı (kendi modeli) | **YOK** | YOK | YOK |
| print_jobs | onaylı yazıcı: `available` + kendi | **YOK** | **YOK** (021; üstlen/baskıya al `api/partner/jobs/{claim,start-printing}`) | YOK |
| print_photos | herkes: `approved`; yazıcı: kendi | **YOK** | YOK | YOK |
| order_disputes | alıcı: kendi | **YOK** (`api/orders/dispute`) | YOK | YOK |
| wallet_transactions | kendi | YOK | YOK | YOK |
| withdrawal_requests | kendi; admin | **YOK** (RPC) | YOK | YOK |
| addresses | kendi | kendi | kendi | kendi |

## 3. Fonksiyonlar ve tetikleyiciler
| Ad | Kim çalıştırır | Ne yapar |
|---|---|---|
| `is_admin()` | SECURITY DEFINER | politikalarda admin kontrolü |
| `handle_new_user` | tetikleyici | kayıtta `profiles` satırı |
| rating/view fonksiyonları | SECURITY DEFINER | puan ortalaması, görüntülenme sayacı |
| `increment_wallet(uid, amount)` | **yalnız service_role** | cüzdan bakiyesi artır (eski; teslim onayı artık `payout_order_delivery` kullanır) |
| `payout_order_delivery(order, buyer, credits)` | **yalnız service_role** | 016: `shipped→delivered` + tüm kazançlar **tek işlemde**; `payout_key` tekil → aynı kazanç iki kez yazılamaz |
| `wallet_reconciliation()` | **yalnız service_role** | 016: bakiye ile hareketlerin işaretli toplamı (fark → incele; `security_audit.sql` SORGU 5) |
| `admin_order_stats()` | **yalnız service_role** | 017: admin özet metrikleri TÜM siparişlerden (GMV = ödenmiş, iptal/iade edilmemiş) |
| `admin_marketplace_metrics(days)` | **yalnız service_role** | 026: son N gün (vars. 90) teslim cirosu, dağıtılan kazanç, platform payı/take rate, zamanında kargo, otomatik/alıcı onayı, sorun oranı, yazıcı başına performans |
| `stamp_order_status_times` | tetikleyici | 024: `status` shipped/delivered olunca `shipped_at`/`delivered_at` damgalar (boşsa) |
| `resolve_takedown(id, action, note, admin)` | **yalnız service_role** | 019: şikâyet kararı tek işlemde; `remove` → model yayından iner; tasarımcının kaldırılmış şikâyet sayısını döner |
| `request_withdrawal(...)` / `resolve_withdrawal(...)` | **yalnız service_role** | çekim talebi (bakiye düşer) / sonuçlandır (reddedilirse iade) |
| `account_deletion_report(uid)` / `account_deletion_prepare(uid, days)` | **yalnız service_role** | hesap silme engelleri+etki / tek işlemde hazırlık |
| `my_profile_private()` | authenticated | kullanıcının **kendi** telefonu ve bakiyesi |
| `protect_profile_columns`, `protect_model_columns`, `protect_rating_columns`, `protect_model_delete` | tetikleyici | bkz. §2 katman 3 |
| `protect_model_rights` | tetikleyici | 019: tarayıcıdan eklenen modelde kaynak beyanı zorunlu; beyan zamanı sunucu saati, sonradan değiştirilemez |
| `clear_showcase_if_unavailable` | tetikleyici | vitrin fotoğrafı onaydan çıkar/silinirse model kopyalarını temizler |

> **Kural:** SECURITY DEFINER fonksiyon yazarsan hemen `REVOKE ALL … FROM PUBLIC, anon, authenticated` + gerekli role `GRANT EXECUTE`. Supabase varsayılanı fonksiyonları herkese açar.

## 4. Storage
`model-files` (**özel**; 018 canlıdaki public sapmasını düzeltir — görüntüleyici `GET /api/models/view-url` ile 10 dk'lık imzalı adres alır, yazıcı `partner/download` ile; herkese açık adres `getPublicUrl` kullanılmaz), `model-thumbnails`, `model-images`, `avatars` (kullanıcı kendi klasörüne yazar), `print-photos` (herkese açık okuma; yazma yalnız service-role; yalnız `image/jpeg`, ≤3 MB), `dispute-photos` (024, **özel**; yazma/okuma yalnız service-role, admin imzalı adresle görür; jpeg/png/webp ≤5 MB). `model-files` yüklemesi 022'den beri yalnız kullanıcının **kendi klasörüne** (`{uid}/…`); UPDATE politikası yok.

## 5. Migration'lar ve DEPLOY SIRASI
| No | İçerik | Kodla ilişkisi / sıra |
|---|---|---|
| 001–006 | ilk şema, storage, çekim talepleri, cüzdan RPC, çok dilli başlık, `order_items` + puan koruması | temel (dosya adlarına bak) |
| 007 | `orders` üzerinde kullanıcı INSERT/UPDATE politikaları kaldırıldı | **önce kod** (`payment/init` admin client ile yazmalı), sonra 007 |
| 008 | `print_jobs` (yoksa kurar) + `print_photos` + vitrin + bucket | **önce DB**, sonra kod |
| 009 | hesap silme: `orders` kolonları + `account_deletion_*` | **önce DB** (hesap silme API'si, anonimleştirme cron'u, PayTR callback/iade `refund_pending`/`cancel_reason`'a bağlı) |
| 010 | güvenlik sıkılaştırma + çekim muhasebesi | **önce DB** (çekim API'si/admin route fonksiyonlara bağlı); sonra kodu hemen deploy et (eski dashboard doğrudan çekim insert'i 010'dan sonra çalışmaz) |
| 011 | canlıdaki tehlikeli politikaların temizliği | bağımsız (tüm yazmalar service-role) |
| 012 | `profiles` telefon/bakiye gizliliği, `my_profile_private()` | **önce KOD** (`dashboard/page.tsx`, `payment/init` güncel), sonra 012 |
| 013 | `order_items.quantity` (1..1000) + `discount_rate` (adet / toplu sipariş temeli) | **önce DB**, sonra kod (yeni `payment/init` ve `confirm-delivery` bu kolonları kullanır; migration tek başına zararsız, varsayılan 1) |
| 014 | model geometrisi (`bbox_*_mm`, `volume_cm3`, `est_weight_grams`, `geometry_*`; kullanıcı yazamaz, `weight_grams` tahminin 0,6–2 katına sıkıştırılır) + `printer_machines` (RLS: yazıcı kendi satırları, `verified` yalnız admin) | **önce DB**, sonra kod (geometri/teklif API'leri, yazıcı paneli). Sonra admin › Katalog › "Eksik model geometrilerini hesapla" |
| 015 | teslim tarihli sipariş (`orders.order_type/delivery_days/due_at/rush_rate/parcels/plan`) + siparişin yazıcı **partilerine** bölünmesi (`print_jobs` UNIQUE(`order_id`,`batch_no`), `offered` durumu, parti kargo kolonları) + tetikleyici: yazıcı tarayıcıdan yalnız `available→claimed`, `claimed→printing` yapabilir | **önce DB, HEMEN ardından kod.** Arada gelen PayTR bildiriminde eski kod `onConflict: order_id` hatası verir → 500 döner, PayTR yeniden dener (sipariş kaybolmaz). Eski kod kargolamayı service-role ile yaptığından tetikleyiciden etkilenmez |
| 016 | teslim onayı + kazanç dağıtımı tek işlemde: `payout_order_delivery()`, `wallet_transactions.payout_key` + tekil indeks, `wallet_reconciliation()` | **önce DB**, sonra kod (yeni `confirm-delivery` fonksiyonu çağırır; eski kod 016'dan etkilenmez) |
| 017 | `admin_order_stats()` (admin özet metrikleri) | **önce DB**, sonra kod (eski kod etkilenmez; DB'siz yeni kodda admin metrikleri 0 görünür, hata loglanır) |
| 018 | `model-files` bucket'ı **private** + bilinen "herkes okur" politikalarını kaldırır | **önce KOD** (görüntüleyici imzalı adrese geçmiş olmalı), **sonra 018**. Ters sırada eski sürümde 3D görüntüleyici dosyayı yükleyemez |
| 019 | yüklemede kaynak/hak beyanı (`models.source_*`, `rights_declared_at` + `protect_model_rights`) + `takedown_requests` + `resolve_takedown()` | **önce DB, HEMEN ardından kod.** 019'dan sonra eski yükleme formu beyansız insert yapar → reddedilir (yükleme hatası); yeni kod 019'suz çalışırsa insert bilinmeyen kolon hatası verir. İkisini art arda yapın |
| 020 | kurumsal fatura kolonları (`orders.billing_*` + CHECK) | **önce DB**, sonra kod. Yeni `payment/init` fatura kolonlarını yalnız kurumsal siparişte yazar → 020'siz deploy'da bireysel ödemeler çalışır, kurumsal sipariş 500 verir |
| 021 | `print_jobs`: `authenticated`/`anon` UPDATE yetkisi (008 kolon yetkisi dahil) ve `printjobs_partner_update` + elle eklenmiş diğer UPDATE politikaları kaldırılır. Üstlenme/baskıya alma yalnız sunucu API'si: bölge = yazıcının bölgesi, `deadline` sunucuda (48 saat; parti işinde `ship_by` daha geçse o) | **önce KOD** (yazıcı paneli `POST /api/partner/jobs/claim` ve `start-printing`'i çağıran sürüm), **sonra 021**. Ters sırada eski panelin "Üstlen"/"Baskıya Al" düğmeleri yetki hatası alır (iş alınamaz, veri bozulmaz). Kod tek başına zararsız: 021'den önce de API service-role ile yazar |
| 022 | `model-files`: canlıdaki gevşek `model_files_auth_upload` politikası kaldırılır; yükleme yalnız kendi klasörüne (`{uid}/…`), sahibi kendi dosyalarını okur | **bağımsız, kod öncesi uygulanabilir** (web yükleme zaten `{uid}/` altına yazıyor) |
| 023 | `orders.legal_version` + `legal_accepted_at` (+ CHECK: ikisi birlikte) — mesafeli satış onayının kaydı | **önce DB**, sonra kod. Yeni `payment/init` bu kolonları her siparişte yazar → 023'süz deploy'da **tüm ödemeler 500** verir |
| 024 | teslim zaman damgaları (`orders.shipped_at/delivered_at/delivery_confirmed_by` + tetikleyici + geriye dönük doldurma) + `order_disputes` + özel `dispute-photos` bucket'ı | **önce DB**, sonra kod. Sipariş takip sayfası `shipped_at`'i seçer, otomatik onay cron'u ve sorun bildir API'si yeni tablo/kolonlara bağlı |
| 025 | `orders.delay_notified_at` + açık ödenmiş siparişler indeksi | **önce DB**, sonra kod (`cron/delay-monitor`) |
| 026 | `admin_marketplace_metrics()` | **önce DB** (024'ten sonra), sonra kod. DB'siz yeni kodda admin raporlarında "metrikler yüklenemedi" görünür, gerisi çalışır |
| 027 | Veri düzeltmesi: admin test hesabındaki kayıtsız 71,85 ₺ bakiye bir `admin_adjustment` hareketiyle deftere işlenir (bakiye değişmez; yalnız o hesap ve fark tam 71,85 iken, bir kez) | **bağımsız** (kod bağımlılığı yok). Sonra `security_audit.sql` SORGU 5 boş dönmeli |

> **Faz B ikinci sprint deploy sırası:** 022 → 023 → 024 → 025 → 026 (canlıda) → kod deploy → **021** → `security_audit.sql`.

**PayTR akışı** 008 + 009'a bağlıdır (`print_jobs.region`, `refund_pending`, `cancel_reason`).

## 6. Migration yazma kuralları
- Dosya adı `NNN_aciklama.sql`; başlıkta **sorun + çözüm + kod/deploy bağımlılığı** yaz.
- **Idempotent** (iki kez çalışınca hata vermesin): `IF NOT EXISTS`, `DROP POLICY/TRIGGER IF EXISTS`, `CREATE OR REPLACE`, `ADD COLUMN IF NOT EXISTS`, `ON CONFLICT DO NOTHING`.
- Yeni tablo → **RLS aç**, politikayı kapalı başlat; yazma yetkisini kullanıcıdan al (`REVOKE INSERT, UPDATE, DELETE … FROM anon, authenticated`).
- Canlı şema sapmış olabilir → `jsonb_populate_record`/dinamik kolon listesi gibi **kolon adına bağımlı olmayan** yaklaşımlar tercih et; varlığını varsaydığın kolonu `ADD COLUMN IF NOT EXISTS` ile garantiye al.
- İstemci kodunda `profiles` yeni kolon okuyacaksa `GRANT SELECT (kolon)` ekle (012 sonrası varsayılan kapalı).
- Uygulamadan sonra `security_audit.sql` (ve ilgili `*_check.sql`) çalıştır.
- Migration'ı **önce temiz bir PostgreSQL'de** iki kez çalıştırıp dene: `bash supabase/tests/run.sh` (geçici PG16 açar, Supabase taklidi `supabase/tests/supabase_stub.sql` + tüm migration'lar; 008+ iki kez; `*.test.sql` senaryoları + `security_audit.sql` SORGU 1'in hepsi `true`). Yeni migration'a `supabase/tests/NNN_*.test.sql` ekle. CI her push'ta çalıştırır.
- **CI:** GitHub Actions `supabase db push` kullanır; geçmiş (`supabase_migrations`) elle uygulananları bilmez → ilk çalıştırmadan önce `supabase migration repair --status applied …`.

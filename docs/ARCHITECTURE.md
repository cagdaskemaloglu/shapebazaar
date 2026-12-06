# ShapeBazaar — Sistem Mimarisi

> Güncel: Ekim 2026. Mobil'e özgü kararlar için `docs/mobile/ARCHITECTURE.md`. Tablo/politika ayrıntıları `DATABASE.md`, güvenlik `SECURITY.md`.

## 1. Genel bakış
```
 Mobil (Expo)  ──┐   Bearer token                    ┌──► Supabase: Postgres (RLS) · Auth · Storage
                 ├──► Web API  (Next.js /api, Vercel)─┤
 Web (Next.js) ──┘   cookie                           ├──► PayTR  (ödeme, iade)
        │                                             └──► Resend (e-posta)
        └──► Supabase doğrudan (anon anahtar + RLS): okuma ve KISITLI yazma (profil, model düzenleme, yazıcı "üstlen")
 Vercel Cron ──► /api/cron/*  ·  GitHub Actions ──► supabase db push (CI, secret'lar düzeltilecek)
```
**İki yazma yolu var ve ayrımı önemli:** (a) *tarayıcı/mobil → Supabase doğrudan*: RLS + kolon yetkileri + tetikleyicilerle sınırlı; (b) *istemci → Next.js API → service-role*: para, sipariş, yazıcı işi, fotoğraf, cüzdan gibi her hassas yazma burada.

## 2. Web (apps/web)
- **Yönlendirme:** `/[locale]/…` (tr, en) next-intl; `apps/web/src/proxy.ts` (Next.js 16 `proxy` kuralı; 4 Kasım 2026'da `middleware.ts`'den taşındı) `/dashboard`, `/upload`, `/profile`, `/orders` yollarını korur; `/api/*` ona takılmaz (her route kendi kimlik doğrulamasını yapar).
- **Kimlik:** Supabase Auth (e-posta/şifre, Google). Sunucuda `createClient()` (cookie), API route'larında `createRequestClient(req)` **hem cookie hem `Authorization: Bearer`** kabul eder (mobil için). Service-role: `createAdminClient()`. Admin kontrolü `requireAdmin()` (`profiles.role = 'admin'`).
- **Başlıca sayfalar:** katalog/ürün (3D viewer), sepet çekmecesi, dashboard (siparişlerim, modellerim, tasarımcı istatistik, yazıcı işleri, cüzdan, ayarlar), partner paneli, admin paneli (onaylar, siparişler, fotoğraflar, katalog, iadeler, çekimler, raporlar), `/payment/success|failed`, `/account/delete`, `/privacy`, `/terms`, `/cookies`, `/contact`.
- **API (başlıca):**
  | Rota | Ne yapar | Kimlik |
  |---|---|---|
  | `POST /api/payment/init` | sepeti sunucuda fiyatlar, sipariş kaydeder, PayTR token'ı alır → `paymentUrl` | cookie/Bearer |
  | `POST /api/payment/callback` | PayTR bildirimi (hash doğrulamalı): sipariş `paid`, yazıcı işi, e-posta | PayTR (hash) |
  | `POST /api/orders/confirm-delivery` | alıcı teslimi onaylar → `delivered`, kazançlar dağıtılır | cookie/Bearer |
  | `GET /api/partner/jobs/list`, `POST …/ship`, `POST/DELETE /api/partner/photos` | yazıcı havuzu/işleri, kargo (fotoğraf kapısı), fotoğraf yükleme | partner (cookie) |
  | `POST /api/wallet/withdraw` | çekim talebi (bakiyeyi düşer) | cookie/Bearer |
  | `POST /api/account/delete` | hesap silme (`dryRun` / `confirm`) | cookie/Bearer |
  | `/api/admin/*` | dashboard-data, models/{approve,list,delete}, photos, photos/review, orders/{refund,refund-pending,test}, withdrawals/update, partners/* | admin |
  | `/api/cron/reset-print-jobs`, `/scrub-order-pii` | süresi dolan işleri havuza döndür; hesabı silinenlerin sipariş kişisel verilerini 30 gün sonra anonimleştir | `CRON_SECRET` |
  (Tam liste: `ls apps/web/src/app/api`.)
- **Deploy:** Vercel, Root Directory `apps/web`. Cron'lar `apps/web/vercel.json`: `reset-print-jobs` 02:00, `scrub-order-pii` 03:00 (UTC).

## 3. Shared paketi (packages/shared)
`pricing/` (formüller + sunucu sepet doğrulaması), `cart/` (zustand sepet store'u, `buildCartItem`), `queries/` (`fetchModels`, `fetchMyOrders/fetchOrderDetail`, baskı fotoğrafı sorguları, `evaluatePrintPhotoGate`), `types/`, `constants/` (kategoriler, malzemeler, renkler), `storage/` (dosya yolu yardımcıları), `phone.ts` (`normalizeTrPhone`). Web ve mobil **aynı** formülleri kullanır; bu yüzden istemci toplamı ile sunucu toplamı eşleşir.

## 4. Veri akışları

### 4.1 Sipariş ve ödeme
1. İstemci sepeti `POST /api/payment/init`'e gönderir (model, malzeme, renk, ölçek, dolgu, adres, dil, beklenen toplam).
2. Sunucu: `collectModelIds` → modelleri DB'den okur (`base_price`, `weight_grams`, `is_published`) → `priceCart` **tüm tutarları yeniden hesaplar** (istemcinin fiyatını yok sayar). Bilinmeyen seçenek/yayında olmayan model → 400. İstemci toplamı sunucudan >₺1 farklıysa → **409 `PRICE_CHANGED`**.
3. Sipariş UUID'si önceden üretilir; `orders` (pending) + `order_items` **service-role** ile yazılır; `merchant_oid` = UUID tiresiz.
4. PayTR `get-token` (sepet satırları + "Kargo" satırı = `payment_amount` kuruş, tek çekim). Başarısızsa bekleyen sipariş **silinir**. Yanıt: `{ paymentUrl, orderId }`.
5. **Web:** `window.location = paymentUrl`. **Mobil:** WebView `paymentUrl`'i ana belge yükler.
6. Ödeme sonrası PayTR kullanıcıyı `…/payment/success|failed?orderId=` adresine yönlendirir (sadece arayüz; mobil bu URL'yi yakalayıp native ekrana geçer).
7. **PayTR bildirimi** `POST /api/payment/callback`: hash doğrulanır → `decideCallbackAction`: `MARK_PAID` (koşullu `pending→paid`; e-posta; `print_jobs` UPSERT), `MARK_FAILED` (iptal), `FLAG_REFUND` (eksik tutar / iptalden sonra ödeme → `refund_pending`), `IGNORE` (tekrar). Geçici hata → `OK` dönülmez, PayTR yeniden dener.

### 4.2 Yazıcı akışı
Yazıcı (onaylı, bölge eşleşen) havuzdan işi **üstlenir** (tarayıcıdan `print_jobs` güncellemesi; kolon yetkileri yalnızca `status, printer_id, claimed_at, deadline`'a izin verir) → **baskıya alır** (`printing`) → her ürün için **≥2 fotoğraf yükler** (`/api/partner/photos`; tarayıcı 1600/640 px JPEG'e küçültür, EXIF atılır) → admin ≥2'sini **onaylar** → yazıcı kargo bilgisini girer (`/api/partner/jobs/ship`: fotoğraf kapısı sunucuda zorunlu; iş `done`, sipariş `shipped`). Süresi dolan işler cron ile havuza döner. Fotoğraf kuralı yalnızca `photos_required = true` işlerde (008'den sonra açılanlar).

### 4.3 Fotoğraf ve vitrin
Fotoğraflar `pending` doğar; admin panelinde onaylar/siler, ürün başına **tek vitrin** seçer (`models.showcase_*`, tetikleyici onay kalkınca/silinince temizler). Onaylılar ürün sayfasında galeri olur (web + mobil); alıcı kendi siparişinin fotoğraflarını sipariş detayında görür. Kartta vitrin fotoğrafı sol üstte mini buton → basınca görsel alanı çevrilir, buton "3D"ye döner (web CSS 3B, mobil state+rAF). Medya çerçevesi 4:3, `contain`.

### 4.4 Teslim ve kazanç
Alıcı "Teslim aldım" der (`confirm-delivery`) → sipariş `delivered`; kazançlar `order_items` kayıtlarından hesaplanıp `wallet_transactions` (`earn`) + `profiles.wallet_balance` olarak yazılır (kural dosyada). Kazanç ancak teslim onayında dağıtıldığı için **kargodaki siparişi olan tasarımcı/yazıcı hesabı silinemez**.

### 4.5 Cüzdan ve çekim
Çekim talebi `POST /api/wallet/withdraw` → `request_withdrawal` (tek işlemde bakiyeyi kilitler, **düşer**, talep + `spend` hareketi yazar; min ₺50, IBAN mod-97). Admin `withdrawals/update` → `resolve_withdrawal` (geçişleri doğrular; reddedilirse bakiyeyi **iade** eder, `balance_held` olmayan eski talepler için iade yok). Ödeme banka havalesi ile **elle** yapılır.

### 4.6 İade
`refund_pending` siparişler (hesap silme iptali, eksik tutar, iptalden sonra ödeme) admin "İadeler" sekmesinden `POST /api/admin/orders/refund` ile PayTR iade API'siyle iade edilir (tam/kısmi), sipariş `refunded` olur.

### 4.7 Hesap silme
`account_deletion_report` engelleri ve etkiyi raporlar (cüzdan bakiyesi/bekleyen çekim, aktif alıcı siparişi, aktif/teslim bekleyen yazıcı işi, modeli kargodaki tasarımcı, admin hesabı). Engel yoksa `account_deletion_prepare` (tek işlem): tasarımcının modellerini içeren kargolanmamış ödenmiş siparişler iptal + `refund_pending`, modeller yayından kalkar, sipariş kişisel verileri **30 gün sonra** anonimleştirilmek üzere işaretlenir; sonra auth kullanıcısı silinir. Web (`/account/delete`, herkese açık URL) ve mobil (Profil) aynı API'yi kullanır.

## 5. Entegrasyonlar
| Servis | Rol | Not |
|---|---|---|
| Supabase | Postgres+RLS, Auth, Storage | Yanlış projeye dikkat; Google OAuth Redirect URL'leri: `exp://**`, `shapebazaar://**` + web callback'leri |
| Vercel | Web barındırma, cron | Root Directory `apps/web` |
| PayTR | Ödeme (iFrame API), iade | Bildirim URL'si panelde; kurulum `PAYTR-KURULUM.md` |
| Resend | İşlem e-postaları | `RESEND_API_KEY` |
| Google OAuth | Giriş | Supabase üzerinden |
| GitHub Actions | `supabase db push` (CI) | Secret'lar (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`) düzeltilecek; geçmiş onarımı gerekir |

## 6. Ortam değişkenleri (adlar; değerler repo'da YOK)
- **Web (Vercel):** `NEXT_PUBLIC_MAX_ORDER_QUANTITY` (toptan anahtarı: bir kalem için azami adet, 1–10000; yok = 1 = kapalı), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `PAYTR_MERCHANT_ID`, `PAYTR_MERCHANT_KEY`, `PAYTR_MERCHANT_SALT`, `PAYTR_TEST_MODE` (`0`/`1` açıkça), `RESEND_API_KEY`, `CRON_SECRET`, `ADMIN_SETUP_KEY` (ilk admin oluşturulunca **sil**).
- **Mobil (`apps/mobile/.env`, EAS'ta `eas env`):** `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_WEB_URL`.

## 7. Depolama (Supabase Storage)
`model-files` (özel; indirme imzalı URL), `model-thumbnails` (herkese açık), `model-images`, `avatars`, **`print-photos`** (herkese açık; yükleme/silme yalnızca sunucudan; dosya adları tahmin edilemez UUID; silinen fotoğrafın dosyası da silinir).

## 8. Roller ve yetki özeti
| Rol | Yapabilir |
|---|---|
| buyer | gezinme, sepet/sipariş, teslim onayı, puan (kargolanmış/teslim edilmiş siparişten sonra), profil, hesap silme |
| designer | model yükleme/düzenleme (yayın admin onayıyla), kazanç, çekim |
| printer_partner (onaylı) | havuz, üstlenme, baskı, fotoğraf, kargo, kazanç, çekim |
| admin | onaylar, siparişler, partnerler, çekimler, fotoğraf onayı/vitrin, katalog silme, iade |
Ayrıntılı politika/kolon yetkileri: `DATABASE.md`.

## 9. Hedef mimari: toptan ve çok yazıcılı üretim (10.2 kısmen UYGULANDI; geri kalanı PLANLANAN)

> **Faz 10.2'de UYGULANAN kısım (1 Kasım 2026):** adet (1–10000) ve basamaklı kademe fiyatı, tek yazıcılı. Fiyat: `packages/shared/src/pricing/bulkPricing.ts` (`BULK_TIERS`, `priceLine`, `normalizeQuantity`) → `priceCart` (sunucu) ve `buildCartItem` (istemci) aynı kuruş hesabını kullanır. Veri: `order_items.quantity / tier_min_quantity / designer_fee_factor / platform_fee_rate` (migration 013); `model_price/print_cost/item_total` = SATIR toplamı. Akış: istemci adedi gönderir → `payment/init` sunucuda doğrular (üst sınır `NEXT_PUBLIC_MAX_ORDER_QUANTITY`, varsayılan 1) ve fiyatlar → PayTR sepeti satır toplamıyla. **Kazanç dağıtımı (4 Kasım 2026):** `packages/shared/src/pricing/payouts.ts` (`calcPayouts`): tasarımcı = model ücretinin tamamı, site = `orders.platform_fee`, yazıcı = toplam − komisyon − tasarımcı; `confirm-delivery` ve yazıcı paneli aynı fonksiyonu kullanır. **Faz 10.3 (4 Kasım 2026):** `printer_profiles` tablosu (migration 014) ve `GET/PUT /api/partner/printer-profile`; `packages/shared/src/production/` (`calcPlateCapacity`, `estimatePlateHours`, `estimateJob`, `parsePrinterProfile`) — tabla kapasitesi ve KABA süre tahmini; model ölçüsü için mevcut `models.dimension_x/y/z` kullanılır (yeni bounding box kolonu gerekmedi; yükleme ekranı 3D dosyadan otomatik doldurur). **Hâlâ taslak olanlar:** 9.3'teki `print_job_batches`; 9.4'teki bölme/QC/konsolidasyon; slicer tabanlı gerçek süre ve nesting.
>
> **Durum: taslak (uygulanmayan kısımlar için).** Bu bölüm proje sahibinin vizyonunu (bkz. `CLAUDE.md` "Vizyon") ve Claude'un önerdiği veri/akış taslağını anlatır. Yukarıdaki §1–§8 **bugünkü gerçek** sistemdir; burası henüz uygulanmamıştır. Alt maddelerin `[Vizyon]`/`[Öneri]` ayrımı ve açık kararlar `TODO.md`'dedir. Uygulandıkça ilgili kısım §4'e taşınır.

### 9.1 Vizyondan gelen sabitler (proje sahibi)
- Ürün sayfaları **1 adetten başlar**; tekli satış değişmeden sürer.
- Adet **1–10.000**; müşteri özel adet girebilir. Toptan için ayrı fiyat; **üretici ve site komisyonu** azalır; kademeler **10 / 100 / 1000 / 10000**.
- Sonraki aşama: **tabla başına adet** ve **yazıcı başına üretim süresi** hesapları.

### 9.2 Bugünkü yapının toptanı engelleyen noktaları
| Bugün | Sorun |
|---|---|
| ~~Sepet kaleminde adet yok~~ | ✅ 10.2'de çözüldü (adet + basamaklı kademe) |
| `print_jobs.order_id UNIQUE`, bir iş = tek yazıcı | Sipariş birden çok yazıcıya bölünemiyor |
| Fiyat = gram×malzeme + sabit ₺50 + %10 komisyon, kargo sabit ₺150 | Adetle/kademeyle ölçeklenmiyor; kurulum maliyeti birim başına tekrarlanır; maliyetin ana kalemi olan **baskı süresi** yok |
| Yazıcı profilinde makine/tabla/malzeme/kapasite yok; iş "ilk gören üstlenir" | Dağıtım için uygun yazıcı bilinemiyor |
| ≥2 fotoğraf + admin onayı her ürün için | Toptanda admin darboğazı |
| Sipariş durum makinesi tek parça (`paid→…→delivered`) | Kısmi parti/kısmi teslim yok |

### 9.3 Önerilen veri modeli (taslak — `[Öneri]`, kesinleşmedi)
- `order_items.quantity` (1–10000, sunucuda zorunlu doğrulama) ve kalemde **sipariş anındaki** kademe/komisyon oranları (`unit_price`, `tier`, `platform_fee_rate`, `printer_share_rate`).
- `print_job_batches` (taslak ad): `job_id → print_jobs`, `printer_id`, `quantity`, `status` (`available → claimed → printing → done | failed`), `deadline`, `printed_at`. Mevcut tek-yazıcı akışı **tek partili iş** olarak çalışmaya devam eder (geriye uyumluluk). `print_jobs.status` partilerden türetilir.
- `printer_profiles` (taslak ad): `printer_id`, makine modeli, **tabla ölçüsü (X×Y×Z)**, desteklenen malzemeler, renk stoğu, haftalık kapasite, tipik teslim süresi, performans metrikleri.
- `models` üzerinde sınır kutusu (bounding box) ölçüsü: tabla yerleşimi için (bugün yalnız `weight_grams` var; yoksa 50 g varsayılır).
- Yeni tablolarda: RLS açık, kullanıcıdan yazma yetkisi yok, hassas yazma service-role (bkz. `SECURITY.md` §4).

### 9.4 Önerilen akış (taslak)
1. **Fiyat:** istemci adedi gönderir → sunucu `priceCart` ile **kademeye göre** birim ve toplamı hesaplar (kuruş/tamsayı); komisyon oranı kademeye bağlı; kurulum maliyeti adetle paylaşılır. İstemci toplamı farklıysa `409 PRICE_CHANGED` (mevcut mantık).
2. **Ödeme:** değişmez (PayTR bildirimi tek doğruluk kaynağı). Büyük tutarlar için limit/taksit/fatura konuları `TODO.md` B11.
3. **Bölme (callback sonrası):** `print_jobs` açıldıktan sonra bir **bölücü** adedi uygun yazıcılara partilere ayırır (yetenek, kapasite, bölge, teslim süresi). Hesap zaman aşımı riski taşıyorsa kuyruk/arka plan işi (`TODO.md` B14). Atama modeli (havuz/otomatik/hibrit) açık karar C5.
4. **Üretim:** yazıcı kendi partisini üstlenir/basar; kalite kontrolü toptanda parti başına örnekleme/ölçü kontrolü (bugünkü ≥2 fotoğraf kuralı tek parça sipariş için kalır).
5. **Sevkiyat:** toplama noktası mı doğrudan mı (C3); çok paketli takip; "tümü geldi" teslim onayı.
6. **Kazanç:** kalemde saklanan oranlarla teslim onayında dağıtılır (kısmi teslimde zamanlama C4).
7. **Arıza:** süresi dolan/başarısız parti başka yazıcıya geçer (mevcut `reset-print-jobs` cron'u parti düzeyine genişler).

### 9.5 Tabla ve süre hesabı (ileri aşama — vizyon)
- **Tabla kapasitesi:** model sınır kutusu × ölçek × tabla ölçüsü → bir turda kaç adet sığar (2B yerleştirme).
- **Süre:** tur sayısı = ⌈adet ÷ tabla kapasitesi⌉; yazıcı başına süre = tur sayısı × tur süresi. Tur süresi ilk aşamada hacim/ağırlık, dolgu ve malzemeden **kaba tahmin**, ileride sunucu tarafı slicer tahmini. Hata payı açıkça gösterilmeli.
- Çıktılar: toptan fiyat (makine saati), bölme dağılımı, teslim süresi tahmini.

# ShapeBazaar — Sistem Mimarisi

> Güncel: Ekim 2026. Mobil'e özgü kararlar için `docs/mobile/ARCHITECTURE.md`. Tablo/politika ayrıntıları `DATABASE.md`, güvenlik `SECURITY.md`.

## 1. Genel bakış
```
 Mobil (Expo)  ──┐   Bearer token                    ┌──► Supabase: Postgres (RLS) · Auth · Storage
                 ├──► Web API  (Next.js /api, Vercel)─┤
 Web (Next.js) ──┘   cookie                           ├──► PayTR  (ödeme, iade)
        │                                             └──► Resend (e-posta)
        └──► Supabase doğrudan (anon anahtar + RLS): okuma ve KISITLI yazma (profil, model düzenleme, yazıcı makineleri)
 Vercel Cron ──► /api/cron/*  ·  GitHub Actions ──► supabase db push (CI, secret'lar düzeltilecek)
```
**İki yazma yolu var ve ayrımı önemli:** (a) *tarayıcı/mobil → Supabase doğrudan*: RLS + kolon yetkileri + tetikleyicilerle sınırlı; (b) *istemci → Next.js API → service-role*: para, sipariş, yazıcı işi, fotoğraf, cüzdan gibi her hassas yazma burada.

## 2. Web (apps/web)
- **Yönlendirme:** `/[locale]/…` (tr, en) next-intl; middleware (Next.js 16'da `proxy` olarak da anılır) `/dashboard`, `/upload`, `/profile`, `/orders` yollarını korur; `/api/*` ona takılmaz (her route kendi kimlik doğrulamasını yapar).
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
Yazıcı (onaylı, bölge eşleşen) havuzdan işi **üstlenir** (`POST /api/partner/jobs/claim`: onaylı yazıcı, iş bölgesi = yazıcı bölgesi, `status='available'` koşullu güncelleme → yarışta biri kazanır, diğeri 409; süre sunucuda 48 saat) → **baskıya alır** (`POST /api/partner/jobs/start-printing`: yalnız sahibi, `claimed`'dan; süre yeniden 48 saat, parti işinde `ship_by` daha geçse o). Kullanıcı `print_jobs`'a doğrudan yazamaz (021) → her ürün için **≥2 fotoğraf yükler** (`/api/partner/photos`; tarayıcı 1600/640 px JPEG'e küçültür, EXIF atılır) → admin ≥2'sini **onaylar** → yazıcı kargo bilgisini girer (`/api/partner/jobs/ship`: fotoğraf kapısı sunucuda zorunlu; iş `done`, sipariş `shipped`). Süresi dolan işler cron ile havuza döner. Fotoğraf kuralı yalnızca `photos_required = true` işlerde (008'den sonra açılanlar).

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
- **Web (Vercel):** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `PAYTR_MERCHANT_ID`, `PAYTR_MERCHANT_KEY`, `PAYTR_MERCHANT_SALT`, `PAYTR_TEST_MODE` (`0`/`1` açıkça), `RESEND_API_KEY`, `CRON_SECRET`, `ADMIN_SETUP_KEY` (ilk admin oluşturulunca **sil**).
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

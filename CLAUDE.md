# ShapeBazaar — Claude için Proje Rehberi

> **Son güncelleme:** Aralık 2026 · Bu dosya her oturumda ilk okunacak şeydir. Ayrıntılar `docs/` altında; en altta dizin var.
> Bir şeyi **doğrulamadan "bitti" deme**: neyin çalıştırılıp test edildiğini, neyin sadece yazıldığını ayrı yaz (bkz. `docs/TESTING.md`).

## Proje nedir?
**ShapeBazaar**, 3D baskı pazaryeri. **Tasarımcılar** 3D model yükler; **alıcılar** modeli 3D viewer'da inceleyip malzeme/renk/ölçek/dolgu seçerek sipariş verir ve öder; **onaylı yazıcı ortakları** siparişi basıp kargolar; alıcı teslimi onaylayınca kazançlar tasarımcı ve yazıcı cüzdanlarına yazılır. Canlı site: `https://www.shapebazaar.com` (TR/EN).
**Amaç (tasarım ve geliştirme kararlarında pusula):** herkesin ve üreticilerin dünya çapındaki modelleri **lisanslı** biçimde bulup **kendi ülkelerindeki yazıcı sahiplerine** bastırıp teslim almasını sağlamak — küresel katalog, yerel üretim. Şu an operasyon Türkiye'de (PayTR, ₺); metinlerde ülkeye özgü iddia yerine "yerel yazıcı" dili kullanılır.
**Arayüz tercihi:** formlar **tek sayfa** (adım/slayt yok) — web ve mobil.
İki istemci: **web** (Next.js, tüm roller) ve **mobil** (Expo, v1'de yalnızca alıcı akışı + profil).

## Repo haritası (npm workspaces monorepo)
```
apps/web/        Next.js 16 (App Router), TypeScript, Tailwind, next-intl (/tr, /en), Supabase SSR. Vercel'e buradan deploy (Root Directory = apps/web)
apps/mobile/     Expo SDK 58 (RN 0.88, React 19.3), expo-router, NativeWind, three/expo-gl, i18next. Expo Go ile geliştirilir
packages/shared/ @shapebazaar/shared — fiyat motoru, sepet store'u, sorgular, tipler, sabitler (web + mobil ortak)
supabase/migrations/  NNN_*.sql — veritabanı değişikliklerinin TEK doğruluk kaynağı
supabase/checks/      canlı veritabanını doğrulayan, SADECE OKUYAN sorgular (security_audit.sql, photo_feature_check.sql)
supabase/tests/      migration + SQL testleri (run.sh, supabase_stub.sql, NNN_*.test.sql) — geçici PG'de
docs/            bu dokümanlar
```
> Kökte `src/`, `messages/`, `package.json`, `next.config.ts` gibi **eski kopyalar** olabilir (monorepo geçişinden kalma). Çalışılan yer `apps/web`. Kökteki eskileri düzenleme; silinebilir.

## Komutlar (kesin script adları için ilgili `package.json`'a bak)
```bash
# Web (apps/web)
npm run build                           # next build: tip denetimi dahil; Vercel'in çalıştırdığı şey bu
npx tsc --noEmit -p tsconfig.json       # hızlı tip denetimi
npm run lint
# Mobil (apps/mobile)
npx expo start -c                       # Expo Go + QR; -c önbelleği temizler (garip davranışta önce bunu dene)
npx tsc --noEmit -p tsconfig.json
npx expo install <paket>                # YALNIZ tek paket kur; `expo install --fix` KULLANMA (pin'leri bozar, bkz. apps/mobile/CLAUDE.md)
# Veritabanı
# supabase/migrations/*.sql → Supabase SQL Editor'da (ya da CI ile) çalıştır; sonra supabase/checks/security_audit.sql
bash supabase/tests/run.sh              # migration'lar geçici PostgreSQL 16'da (iki kez) + SQL testleri + denetim (canlıya dokunmaz)
# Kök
npm test                                # packages/shared + apps/web birim/route testleri (vitest)
node scripts/check-i18n.mjs             # TR/EN anahtar eşitliği (web + mobil)
# CI: .github/workflows/ci.yml her push'ta hepsini + next build + mobil tsc çalıştırır
```

## Altın kurallar (ihlal etme)
1. **İstemciye güvenme.** Fiyat, tutar, rol, durum sunucuda hesaplanır/doğrulanır. Anon anahtarı herkesin elinde; bir kullanıcı kendi JWT'siyle PostgREST'e doğrudan istek atabilir. Her yazma için sor: *"kullanıcı bunu API'yi atlayıp doğrudan çağırırsa ne olur?"*
2. **Hassas yazmalar yalnızca sunucuda, service-role ile:** `orders`, `order_items`, `print_jobs` (oluşturma), `print_photos`, `withdrawal_requests`, `wallet_transactions`, cüzdan bakiyesi. Kullanıcıya bu tablolarda INSERT/UPDATE/DELETE yetkisi **verme**.
3. **Veritabanı değişikliği = migration dosyası.** Panelden elle değişiklik yapma; yaptıysan hemen migration'a çevir. Migration'lar **idempotent** olmalı (`IF NOT EXISTS`, `DROP … IF EXISTS`, `CREATE OR REPLACE`). **Canlı şema migration dosyalarından sapmış olabilir** → doğrulamak için `supabase/checks/security_audit.sql`. (`docs/DATABASE.md`)
4. **`profiles` üzerinde `.select("*")` / `.select()` YASAK** (telefon ve bakiye kolon düzeyinde kapalı; hata verir). Açık kolon listesi kullan. Kendi telefon/bakiyen için `rpc("my_profile_private")`.
5. **Migration ↔ kod deploy sırası önemlidir.** Hangisinin önce çalışacağı `docs/DATABASE.md` §5'te. Ödeme/cüzdan/güvenlik kodu DB fonksiyonlarına bağlıdır.
6. **Para ve güvenlik koduna test yaz** ve gerçek çıktıyı gör (bkz. `docs/TESTING.md`). Fiyat motoru, ödeme bildirimi, çekim, hesap silme böyle doğrulandı.
7. **Gizli anahtarlar repo'da/zip'te olmaz.** `.env*` paylaşılmaz. `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*` herkese açıktır; sır koyma.
8. **Kullanıcıya görünen her metin i18n'dedir** (web `apps/web/messages/{tr,en}.json`, mobil `apps/mobile/lib/i18n/locales/{tr,en}.json`). Anahtarlar iki dilde **eşit** olmalı.
9. **Ödemenin kesin sonucu yalnızca PayTR bildirimidir** (`/api/payment/callback`, hash doğrulamalı). Başarı/başarısız sayfaları sadece arayüzdür; onlara güvenme.
10. **Her görev sonunda** ilgili dokümanı güncelle (`docs/ROADMAP.md`, gerekirse `DECISIONS.md`).

## Alan bilgisi
**Roller** (`profiles.role`): `buyer`, `designer`, `printer_partner` (+ `is_partner_approved`), `admin`. Rol, bakiye ve partner onayı kullanıcı isteğiyle değiştirilemez (tetikleyici korur); admin yetkisi `requireAdmin()` ile `profiles.role`'e bakar.
**Sipariş durumları** (`orders.status`): `pending → paid → in_print → printed → shipped → delivered`; yan dallar `cancelled`, `refunded`. Ödemesi alınmış sipariş = `paid_at` dolu.
**Yazıcı işi** (`print_jobs.status`): `available → claimed → printing → done`; `failed` (iptal). İş, ödeme bildirimiyle açılır; havuz alıcının bölgesine (`region`) göre filtrelenir.
**Fiyat:** tek kaynak `packages/shared/src/pricing/` (`printPricing.ts` formüller/sabitler, `cartPricing.ts` sunucu doğrulaması). Ağırlığı kayıtlı olmayan model 50 g sayılır. Kargo ve komisyon oranı sabit (dosyada).
**Baskı fotoğrafı kuralı:** yazıcı kargo bilgisini girmeden önce her ürün için **≥2 fotoğraf yüklemiş ve admin ≥2'sini onaylamış** olmalı (`evaluatePrintPhotoGate`); onaylılar ürün sayfasında görünür; admin ürün başına tek **vitrin** fotoğrafı seçer (kartta mini buton → çevirme).

## Nerede ne var (sık aranan)
| Konu | Yer |
|---|---|
| Fiyat formülü / sunucu fiyat doğrulaması | `packages/shared/src/pricing/printPricing.ts`, `cartPricing.ts` |
| Ödeme başlatma / bildirim / iade | `apps/web/src/lib/paytr.ts`, `app/api/payment/{init,callback}`, `app/api/admin/orders/{refund,refund-pending}` |
| Kimlik (cookie + Bearer) | `apps/web/src/lib/supabase/requestClient.ts` (`createRequestClient`), `adminGuard.ts` |
| Yazıcı akışı, fotoğraf, kargo | `app/api/partner/{jobs/*,photos}`, `components/partner/*` |
| Admin | `app/api/admin/*`, `components/admin/*` |
| Cüzdan / çekim | `app/api/wallet/withdraw`, `app/api/admin/withdrawals/update`, `lib/iban.ts` |
| Teslim onayı + kazanç dağıtımı | `app/api/orders/confirm-delivery` → `payout_order_delivery()` (016, tek işlem) |
| Model dosyasına erişim (görüntüleyici) | `app/api/models/view-url` (imzalı adres), kural `packages/shared/src/storage` `canViewModelFile`; bucket private (018) |
| Lisans beyanı / şikâyet (takedown) | yükleme formu `components/upload`, `app/api/takedown`, `app/[locale]/report`, `app/api/admin/takedowns`, `components/admin/TakedownsAdmin.tsx`, migration 019 |
| Kurumsal fatura | `packages/shared/src/billing.ts` (`parseBilling`, VKN/TCKN), `payment/init`, `CartDrawer`, migration 020 |
| Route testleri (sahte Supabase) | `apps/web/src/test/fakeSupabase.ts`, `apps/web/src/app/api/**/route.test.ts` |
| Hesap silme | `app/api/account/delete`, `app/[locale]/account/delete`, mobil `app/account/*`, migration 009 |
| Cron'lar | `apps/web/vercel.json` → `app/api/cron/{reset-print-jobs,scrub-order-pii,auto-confirm-delivery,delay-monitor}`; yetki `lib/cronAuth.ts` `isCronRequest` (`CRON_SECRET`) |
| Mesafeli satış onayı | sürüm `packages/shared/src/legal.ts`, sayfa `app/[locale]/legal/distance-sales`, `payment/init` (400 `LEGAL_*`), `CartDrawer`, mobil `cart`/`checkout`, migration 023 |
| Satıcı / veri sorumlusu bilgileri (yasal metinler) | `packages/shared/src/company.ts` (`COMPANY_INFO`; eksikse admin panelinde uyarı) |
| Sorun bildir / otomatik teslim onayı | kurallar `packages/shared/src/disputes.ts`; web `app/api/orders/dispute`, `components/orders/DisputeSection.tsx`, mobil `components/DisputeSection.tsx`, `app/api/admin/disputes`, `components/admin/DisputesAdmin.tsx`, `lib/{disputes,deliveryPayout}.ts`, migration 024 |
| Admin pazaryeri metrikleri | `admin_marketplace_metrics()` (026) → `api/admin/dashboard-data` → `components/admin/MarketplaceMetrics.tsx` |
| Güvenlik başlıkları / CSP | `apps/web/next.config.ts` (`CSP` uygulanıyor; yeni dış kaynak buraya) |
| Mobil ekranlar | `apps/mobile/app/` (`(tabs)`, `checkout`, `payment`, `account`, `auth`) |

## Bilinen tuzaklar (zor yoldan öğrenildi)
- **Canlı DB sapması:** `print_jobs` canlıda hiç yoktu; panelden elle eklenmiş tehlikeli politikalar vardı (011 temizledi). Varsayma, `security_audit.sql` ile doğrula.
- **Yanlış Supabase projesi:** migration bir kez yanlış projede çalıştırıldı. Uygulamanın bağlandığı proje referansı Vercel/Expo env'lerindeki URL'dedir; SQL Editor'ün hangi projede açık olduğuna bak.
- **Mobil `Animated` güvenilmez** bu kurulumda (kart görüntüsü bir basış geride kaldı/beyaz kaldı) → `ModelCard` state + `requestAnimationFrame` ile çizer. Yeni animasyon eklerken önce cihazda dene.
- **WebView'da iframe gezintisi yakalanmaz** → PayTR ödeme adresi **ana belge** olarak yüklenir.
- **Expo Go + Google OAuth:** Supabase, IP host'lu (LAN) redirect'i allow-list'e bakmadan reddeder → dev'de host `127.0.0.1`'e çevrilir; Supabase Redirect URL'lerinde `exp://**` ve `shapebazaar://**` bulunmalı.
- `merchant_oid` yalnızca alfanümerik → sipariş UUID'si **tiresiz** gönderilir.
- PayTR bildirimi **tekrar gelir**; her adım idempotent, yanıt düz metin `OK`.
- Mobilde **3MF yok**; `three@0.162.0` ve `nativewind@4.1.23` sabit.
- **Eski iyzico kodu** kalktı; `lib/iyzico.ts` varsa silinecek (`docs/PAYTR-KURULUM.md`).
- **`model-files` için `getPublicUrl` KULLANMA:** bucket özel; görüntüleyici `fetchModelViewUrl` / `getModelViewUrl` ile imzalı adres alır.
- **Modül seviyesinde sır isteyen istemci oluşturma** (ör. `new Resend(process.env.X)` dosyanın en üstünde): anahtarsız ortamda (CI) `next build` kırılır → istek anında oluştur.
- **Para/güvenlik route'una test:** `apps/web/src/test/fakeSupabase.ts` ile route'u gerçek veritabanı olmadan çalıştır (örnek: `payment/callback/route.test.ts`). Testin gerçekten yakaladığını kodu bilerek bozup gör.
- **CHECK kısıtında NULL tuzağı:** `col ~ '…'` NULL olunca CHECK geçer → `col IS NOT NULL AND …` yaz (019'da test yakaladı).
- **Fiyat gösterimi her dilde ₺** (`formatPrice` → shared `formatTRY`); kurla $'a çevirme yok.

## Çalışma biçimi
- Görev öncesi: `docs/ROADMAP.md` (nerede kaldık) → dokunulan alanın dokümanı (`DATABASE.md`, `SECURITY.md`).
- Görev sonrası: tip denetimi + `next build` + ilgili testler; sonra dokümanları güncelle; sonuçta **doğrulananı/doğrulanamayanı** açıkça yaz.
- Kullanıcıdan hata alırken: tam hata çıktısı/ekran görüntüsü, ortam (Expo Go mu, cihaz/iOS sürümü, web tarayıcı) iste.
- Mümkünse `Git` ile çalış (zip yerine). Claude'un repo'ya doğrudan eriştiği ortam (ör. Claude Code) tam derleme/test doğrulamasını mümkün kılar.

## Doküman dizini
| Dosya | İçerik |
|---|---|
| `docs/ARCHITECTURE.md` | sistem mimarisi, akışlar (sipariş/ödeme/yazıcı/fotoğraf/cüzdan/hesap silme), entegrasyonlar, env |
| `docs/DATABASE.md` | şema özeti, yetki modeli, fonksiyon/tetikleyiciler, migration tablosu ve deploy sırası |
| `docs/SECURITY.md` | tehdit modeli, kurallar, denetim geçmişi, kalan riskler, yeni özellik kontrol listesi |
| `docs/DECISIONS.md` | alınan kararlar ve gerekçeleri (tarihli) |
| `docs/TESTING.md` | doğrulama durumu, test yöntemleri, cihaz test listeleri |
| `docs/ROADMAP.md` | fazlar ve açık işler (güncel durum) |
| `docs/STARTUP-PLANI.md` | yatırım alabilir startup planı: açık kararlar (K1–K6), Faz A–F yapılacaklar, metrikler |
| `docs/PAYTR-KURULUM.md` | PayTR kurulumu, yama, canlıya alma |
| `docs/FAZ8-STORE-HAZIRLIK.md` | mağaza başvurusu kontrol listesi |
| `docs/mobile/ARCHITECTURE.md`, `apps/mobile/CLAUDE.md` | mobil mimari kararlar ve mobil kurallar |

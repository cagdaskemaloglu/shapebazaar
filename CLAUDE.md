# ShapeBazaar — Claude için Proje Rehberi

> **Son güncelleme:** Kasım 2026 · Bu dosya her oturumda ilk okunacak şeydir. Ayrıntılar `docs/` altında; en altta dizin var.
> Bir şeyi **doğrulamadan "bitti" deme**: neyin çalıştırılıp test edildiğini, neyin sadece yazıldığını ayrı yaz (bkz. `docs/TESTING.md`).

## Proje nedir?
**ShapeBazaar**, 3D baskı pazaryeri. **Tasarımcılar** 3D model yükler; **alıcılar** modeli 3D viewer'da inceleyip malzeme/renk/ölçek/dolgu seçerek sipariş verir ve öder; **onaylı yazıcı ortakları** siparişi basıp kargolar; alıcı teslimi onaylayınca kazançlar tasarımcı ve yazıcı cüzdanlarına yazılır. Canlı site: `https://www.shapebazaar.com` (TR/EN).
İki istemci: **web** (Next.js, tüm roller) ve **mobil** (Expo, v1'de yalnızca alıcı akışı + profil).

## Sürüm uyumu (Kasım 2026)
- **Mobil Expo SDK 58'dedir** (1 Kasım 2026'da 57'den yükseltildi): `expo ^58`, `react-native 0.88.1`, `expo-router ~58`. **`react` ve `react-dom` tüm workspace'te AYNI sürüm (19.3.0) olmak zorunda:** React Native 0.88 `react ^19.3.0` ister ve Metro tek React kopyası bekler; web (`apps/web`) bu yüzden 19.2.4 → 19.3.0'a çıkarıldı. React'i yalnız bir tarafta güncelleme.
- `react-native-reanimated 4.7.1` ve `react-native-worklets 0.13.0` kök `package.json`'dadır (SDK 58'in beklediği sürümler; Metro/babel eklentisi `apps/mobile`'dedir).
- Mobil paketleri **`npx expo install <paket>`** ile ekle/güncelle (`npm install` değil; SDK'ya uygun sürümü seçer). SDK yükseltmesinden sonra `npx expo-doctor@latest` çalıştır.
- **iPhone'daki Expo Go yalnızca en son SDK'yı destekler** (iOS'ta eski sürüm kurulamaz). SDK ile Expo Go uyuşmazsa hata: "Project is incompatible with this version of Expo Go".

## Vizyon ve bugünkü durum (Kasım 2026)
**Slogan:** *"İhtiyacın olan baskıyı ve adedini seç, 1 veya binlerce yazıcı aynı anda siparişin için çalışsın."* Amaç: tasarımcılara ve yazıcı sahiplerine para kazandırmak; toptan ve perakende alıcıya en uygun miktarda hizmet.
**Planlanan toptan katman (proje sahibinin vizyonu):** ürün sayfaları **1 adetten başlar** (tekli satış sürer); adet **10.000'e kadar**, müşteri özel adet girebilir (20, 537, 3380…); toptan için ayrı fiyat, **üretici ve site komisyonu azalır**, kademeler **10 / 100 / 1000 / 10000**; ileride "bir tablaya kaç adet sığar" ve "bir yazıcı ne kadar sürede bitirir" hesapları.
> ⚠️ **Durum (1 Kasım 2026):** Faz 10.2 ile **adet (1–10000) ve basamaklı kademe fiyatı tek yazıcılı olarak kodlandı** (`packages/shared/src/pricing/bulkPricing.ts`; tasarımcı model ücreti her basamakta yarıya iner; site komisyonu kademeli (%10 → %9 → %8 → %7 → %6, en az %3); kazanç: tasarımcı model ücretinin TAMAMI, site yalnız komisyon, yazıcı = toplam − komisyon − tasarımcı (`pricing/payouts.ts`); migration 013). **Faz 10.3 (4 Kasım 2026):** yazıcı profili (`printer_profiles`, migration 014, panelde "Yazıcım") ve tabla/süre KABA tahmini (`packages/shared/src/production/`); tahminler para hesabına girmez. **Hâlâ yok:** çok yazıcılı bölme (`print_jobs.order_id UNIQUE` → sipariş = TEK yazıcı), yazıcı yetenek/kapasite profili, tabla/süre hesabı, toptan kargo/QC. Bu yüzden toptan anahtarı `NEXT_PUBLIC_MAX_ORDER_QUANTITY` **varsayılan 1 (kapalı)**; Faz 10.4 olmadan gerçek müşteriye açma. Hedef mimari: `docs/ARCHITECTURE.md` §9. Tüm iş listesi, **faz planı (10.1–10.6)**, bulgular ve açık kararlar: **`docs/TODO.md`**; ilerleme: `docs/ROADMAP.md` Faz 10. Slogan/"binlerce yazıcı" iddiasını, çok yazıcılı akış çalışmadan arayüz metinlerinde vaat olarak ekleme. Açık: C9 (işçilik ₺50 birim başına ve kargo sabit ₺150 toptanda), C10 (fiyat ölçeği doğrusal, fiziksel kütle küp). **Para kuralları yalnız `bulkPricing.ts` (kademeler) ve `payouts.ts` (kazanç) içinde değişir; arayüz ve `confirm-delivery` bunları kullanır.**

## Repo haritası (npm workspaces monorepo)
```
apps/web/        Next.js 16 (App Router), TypeScript, Tailwind, next-intl (/tr, /en), Supabase SSR. Vercel'e buradan deploy (Root Directory = apps/web)
apps/mobile/     Expo SDK 58 (React Native 0.88, React 19.3.0), expo-router, NativeWind, three/expo-gl, i18next. Expo Go ile geliştirilir
packages/shared/ @shapebazaar/shared — fiyat motoru, sepet store'u, sorgular, tipler, sabitler (web + mobil ortak)
supabase/migrations/  NNN_*.sql — veritabanı değişikliklerinin TEK doğruluk kaynağı
supabase/checks/      canlı veritabanını doğrulayan, SADECE OKUYAN sorgular (security_audit.sql, photo_feature_check.sql)
docs/            bu dokümanlar
```
> Kökte yalnızca monorepo dosyaları durur (`package.json` workspaces, `package-lock.json`, `.npmrc`, `vercel.json`). Eski `src/`, `messages/`, yapılandırma kopyaları ve `apps/mobile/CLAUDE/` **1 Kasım 2026'da silindi** (Faz 10.1); geri getirme. Web kodu yalnız `apps/web`'dedir.

## Komutlar (kesin script adları için ilgili `package.json`'a bak)
```bash
# Web (apps/web)
npm run build                           # next build: tip denetimi dahil; Vercel'in çalıştırdığı şey bu. Yerelde Supabase URL/ANON/SERVICE_ROLE, SITE_URL ve RESEND_API_KEY (sahte olabilir) gerekir
npx tsc --noEmit -p tsconfig.json       # hızlı tip denetimi
npm run lint                            # baseline: 91 hata / 47 uyarı (TODO A15); build lint çalıştırmaz
# Kök (paylaşılan paket testleri)
npm test                                # TÜM workspace testleri (221): packages/shared + apps/web (vitest); .npmrc legacy-peer-deps=true olduğu için `vite` devDependency'si açıkça tanımlı
npx tsx scripts/backfill-model-dimensions.ts   # eski modellerin boş ölçülerini dosyadan doldurur (KURU ÇALIŞTIRMA; --apply ile yazar; `--selftest` ağsız)
# Mobil (apps/mobile)
npx expo start -c                       # Expo Go + QR; -c önbelleği temizler (garip davranışta önce bunu dene)
npx tsc --noEmit -p tsconfig.json
npx expo install <paket>                # YALNIZ tek paket kur; `expo install --fix` KULLANMA (pin'leri bozar, bkz. apps/mobile/CLAUDE.md)
# Veritabanı
# supabase/migrations/*.sql → Supabase SQL Editor'da (ya da CI ile) çalıştır; sonra supabase/checks/security_audit.sql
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
10. **Her görev sonunda** ilgili dokümanı güncelle (`docs/ROADMAP.md`, `docs/TODO.md`, gerekirse `DECISIONS.md` / `ARCHITECTURE.md`).
11. **Adet ve kademeli (toptan) fiyat yalnızca sunucuda hesaplanır** ve üst sınırı (10.000) sunucuda zorlanır; istemcinin adet/tutarına güvenme. Kademe oranları sipariş anında kalemde saklanır (sonradan tablo değişse eski siparişin kazancı değişmesin). *(Faz 10.2'de uygulandı: `priceCart` + `normalizeQuantity`; kademe oranları `order_items`'ta saklanır.)* **Deploy sırası: önce migration 013 ve 014, sonra kod.**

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
| Teslim onayı + kazanç dağıtımı | `app/api/orders/confirm-delivery` |
| Hesap silme | `app/api/account/delete`, `app/[locale]/account/delete`, mobil `app/account/*`, migration 009 |
| Cron'lar | `apps/web/vercel.json` → `app/api/cron/{reset-print-jobs,scrub-order-pii}` (`CRON_SECRET`) |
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
- **Ödeme sağlayıcısı PayTR'dır** (İyzico tamamen kaldırıldı, Faz 10.1). Web `CartDrawer.tsx` `payment/init`'in döndürdüğü `paymentUrl`'e yönlendirir; bu akış **henüz PayTR test ödemesiyle denenmedi** (`TODO.md` A7). Yeni ödeme koduna İyzico/`checkoutFormContent` mantığı ekleme.
- **Slogan ≠ özellik:** "binlerce yazıcı" şu an çalışan bir şey değil (adet ve çok yazıcılı bölme yok). Pazarlama metni ve ana sayfa sayaçları gerçekle uyumlu tutulmalı (`TODO.md` B15).
- **Adet/toptan eklerken eski varsayımlar kırılır:** `print_jobs.order_id UNIQUE` (tek yazıcı), sabit ₺50 işçilik ve ₺150 kargo (birim başı/toplu doğru değil), "her ürün için ≥2 fotoğraf + admin onayı" kuralı (toptanda admin darboğazı) ve `orders.status` makinesi (kısmi teslim yok). Bunları değiştirmeden toptanı bağlama.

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
| `docs/TODO.md` | **yapılacaklar ve faz planı (10.1–10.6):** zemin/teknik borç, toptan + çok yazıcılı üretim vizyonu, açık kararlar (kaynak etiketli: Vizyon/Bulgu/Öneri) |
| `docs/PAYTR-KURULUM.md` | PayTR kurulumu, yama, canlıya alma |
| `docs/FAZ8-STORE-HAZIRLIK.md` | mağaza başvurusu kontrol listesi |
| `docs/mobile/ARCHITECTURE.md`, `apps/mobile/CLAUDE.md` | mobil mimari kararlar ve mobil kurallar |

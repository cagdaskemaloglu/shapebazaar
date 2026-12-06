# Test ve Doğrulama

> Dürüst durum: neyin **gerçekten çalıştırıldığı**, neyin **sadece yazıldığı**. Güncel: Ekim 2026.

## 1. Otomatik doğrulama (Claude'un çalıştırdığı)
Bunlar geliştirme ortamında (embedded PostgreSQL + Node) çalıştırıldı; **repo'da kalıcı test dosyası olarak YOK** (aşağıdaki öneriye bak). Her biri değiştirildiğinde yeniden yazılıp çalıştırılmalı.

| Alan | Yöntem | Kapsam |
|---|---|---|
| Sunucu fiyat motoru (`priceCart`) | birim | 25 senaryo + istemci formülüyle 200 malzeme×ölçek×dolgu kombinasyonunda birebir eşleşme; sahte fiyat, bilinmeyen seçenek, prototype anahtarı, yayında olmayan model, kuruş toplamı |
| Baskı fotoğrafı kapısı (`evaluatePrintPhotoGate`) | birim | 11 senaryo (yükle/onay bekle/yetersiz/çok ürün) |
| IBAN, telefon normalizasyonu | birim | 9 + 14 senaryo |
| PayTR kütüphanesi (`lib/paytr.ts`) | birim | 45: imzalar **bağımsız Python HMAC'iyle** karşılaştırıldı; bildirim doğrulama (sahte/değiştirilmiş), `merchant_oid` eşleme, karar tablosu, sahte `fetch` ile token/iade |
| `payment/callback` | uçtan uca (sahte DB, gerçek `next/server`, gerçek imza) | 24: sahte hash, tekrar/eşzamanlı bildirim (tek e-posta, tek iş), eksik tutar, iptal edilmiş siparişe ödeme, hata → yeniden deneme |
| `payment/init` | uçtan uca | 16: sunucu fiyatı, sahte düşük fiyat → 409, PayTR token hatasında hayalet sipariş silinir, eksik yapılandırma → 503 |
| `admin/orders/refund` | uçtan uca | 15: yetki, çift iade koruması, kısmi iade, PayTR hatası, kayıt yazılamazsa uyarı |
| SQL 008–012 | **gerçek PostgreSQL**, canlıyı taklit eden şema (RLS, rol geçişi, tetikleyici, cascade) | 008 RLS/yetki/tetikleyici/cascade; 009 engeller/etki/yetki/anonimleştirme; 010 saldırılar **öncesi/sonrası** (tam ve sapmış şemada) + çekim durum makinesi; 011 saldırılar öncesi/sonrası; 012 22 senaryo. Hepsi iki kez çalıştırılarak idempotentlik de denendi |
| Tip denetimi | `tsc` | Faz 8.8'e kadar tüm repo + `next build` geçti. **Faz 9'da (PayTR) tam repo yoktu:** yeni dosyalar gerçek `next`/`supabase-js` tipleriyle, eksik bağımlılıklar için taslaklarla denetlendi; **tam `next build` çalıştırılmadı** |
| Mobil | `tsc` | Yalnız ortama bağlı bilinen hatalar: `global.css` tipi, `react-native-webview` (paket kurulu değilken) |

### 1 Kasım 2026 doğrulaması (Faz 10.1, temiz `npm install` sonrası)
| Komut | Sonuç |
|---|---|
| `npm test` (kök → `packages/shared`) | ✅ 14/14 (yalnız `printPricing.test.ts`). Önce iki hata düzeltildi: eksik `vite` devDependency ve eski `@/lib/printPricing` içe aktarma yolu |
| `npx tsc --noEmit` (`apps/web`) | ✅ exit 0 |
| `npx next build` (`apps/web`, sahte env) | ✅ exit 0 — **Faz 9'dan beri ilk tam build**. Gerçek Supabase/PayTR ile çalışma zamanı denenmedi |
| `npx eslint src` (`apps/web`) | ⚠️ 91 hata / 47 uyarı (baseline, `TODO.md` A15) |
**4 Kasım 2026 (test genişletme):** kök `npm test` artık TÜM workspace testlerini çalıştırır → **221 test**: `packages/shared` 176 (+ `bounds.test.ts` model ölçü ayrıştırıcıları, + `printPhotos.test.ts` fotoğraf kuralı) ve `apps/web` 45 (**yeni:** `vitest` devDependency + `test` betiği; `iban.test.ts`, `paytr.test.ts` — imzalar BAĞIMSIZ olarak testte yeniden kurulur, bildirim kararı tüm dalları ve toptan tutar kuruş yuvarlamasını kapsar). Hâlâ repoda olmayanlar: telefon doğrulaması, API uç entegrasyonları, SQL senaryoları (`TODO.md` A20).

**4 Kasım 2026 (Faz 10.3):** `production.test.ts` (35 test: tabla kapasitesi, kütle/süre, `estimateJob`, `parsePrinterProfile`) → `packages/shared` **160/160**.

**4 Kasım 2026:** `payouts.test.ts` (kazanç dağıtımı) ve kademeli komisyon testleri eklendi → `packages/shared` **125/125**.

**Faz 10.2 (1 Kasım 2026) güncellemesi:** kalıcı testler `packages/shared`'da **107/107** geçiyor: `printPricing.test.ts` (14), `bulkPricing.test.ts` (38: kademe sınırları, adet doğrulama, `priceLine` kuruş tutarlılığı), `cartPricing.test.ts` (55: adet/kademe, geçersiz adet reddi, istemci–sunucu birebir eşitlik). Yukarıdaki tablodaki diğer testler (photo gate, IBAN/telefon, PayTR, callback/init/refund, SQL 008–013) hâlâ tek seferlik betik (`TODO.md` A20). Web `tsc` ✅, `next build` ✅ (`NEXT_PUBLIC_MAX_ORDER_QUANTITY=10000` ile), lint baseline 91 hata (değişmedi).

### Öneri: testleri repo'ya taşı
Bu testler tek seferlik betikler. Kalıcı olması için `vitest` ile `apps/web/src/**/*.test.ts` ve `packages/shared/src/**/*.test.ts` olarak taşınmalı; SQL senaryoları için `supabase/tests/` (pgTAP ya da betik) açılmalı. CI'da her push'ta `tsc` + `next build` + testler çalışmalı.

## 2. Hiç çalıştırılmadı / senin doğrulaman gerekenler (cihaz ve canlı)
Claude bunları çalıştıramaz (cihaz, canlı Supabase/Vercel, PayTR hesabı gerekir).
- [ ] **011** ve **012** canlıya uygulandı mı; `security_audit.sql` sorgu 1 hepsi `true`, sorgu 3'te telefon/bakiye/IBAN yok
- [ ] **Faz 9 derlemesi:** `npm run build` (ya da Vercel preview) temiz mi; `CartDrawer.tsx` yaması yapıldı mı
- [ ] **PayTR test ödemesi** (web + mobil; başarılı/başarısız), sipariş birkaç saniyede `paid`, yazıcı işi, e-posta; iade (admin → İadeler)
- [ ] Mobil: ödeme WebView'i kapanıp native ekrana geçiyor mu; Siparişler'de sipariş görünüyor mu; "Teslim aldım"
- [ ] Mobil kart çevirmesi (bir basışta fotoğrafa dönüyor, "3D" ile geri), beyaz kalma/ince şerit yok
- [ ] Mobil 3D viewer: döndürme hissi, pinch, renk seçimi modele uygulanıyor
- [ ] Fotoğraf görüntüleyici: kapatınca kendiliğinden açılmıyor
- [ ] Profil: düzenleme (kullanıcı adı çakışması dahil), dil kalıcılığı (uygulamayı kapat-aç), web bağlantıları
- [ ] Hesap silme: temiz hesap, bakiyeli hesap (engel), tasarımcı hesabı (iptal uyarısı); web `/account/delete`
- [ ] Yazıcı akışı uçtan uca: üstlen → fotoğraf yükle → admin onayı → kargola; vitrin seçimi → kart ve ürün sayfası
- [ ] Çekim: talep (bakiye düşüyor), admin reddet (iade), ödendi
- [ ] Faz 3: satın alma şartıyla puan verme
- [ ] GitHub Actions: secret'lar düzeltilip `repair` + `push` çalıştı mı

## 3. Elle test notları
- Mobil değişiklikten sonra `npx expo start -c`. Hata raporunda cihaz + iOS sürümü + Expo Go mu belirt.
- Ödeme testlerinde `PAYTR_TEST_MODE=1`; canlıda ilk iadeyi küçük tutarla dene.
- Vercel loglarında aranacak: `[paytr callback] … → MARK_PAID`; `HASH DOĞRULANAMADI` = anahtar/salt yanlış.
- Canlı veritabanı şüphesinde: `supabase/checks/security_audit.sql`, `photo_feature_check.sql`.
- **Mobil doğrulama (SDK 58, 1 Kasım 2026):** `cd apps/mobile && npx tsc --noEmit` (temiz), `npx expo export --platform ios|android` (Metro paketleme denemesi; cihaz gerektirmez), `npx expo-doctor@latest` (ağ gerektirir). Cihaz testi hâlâ elle (`TODO.md` A23).

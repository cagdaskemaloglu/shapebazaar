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

### Öneri: testleri repo'ya taşı
Bu testler tek seferlik betikler. Kalıcı olması için `vitest` ile `apps/web/src/**/*.test.ts` ve `packages/shared/src/**/*.test.ts` olarak taşınmalı; SQL senaryoları için `supabase/tests/` (pgTAP ya da betik) açılmalı. CI'da her push'ta `tsc` + `next build` + testler çalışmalı.

- **Aralık 2026 (toplu sipariş temeli):** `npm test` (packages/shared, vitest) → **41/41 geçti**: adet/indirim (`quantity.test.ts`), istemci–sunucu fiyat eşitliği her adette, sepet `setQuantity`, kazanç formülü + "dağıtılan ≤ tahsil edilen" (`earnings.test.ts`), üretim planlayıcı — 30 adet/3 gün örneği, kısmi plaka, en erken teslim (`planner.test.ts`). Migration 013 temiz PostgreSQL 16'da iki kez çalıştırıldı, adet 0 reddedildi. Web `tsc` temiz. (`next build` sahte env değerleriyle geçti. vitest'in `vite` eşi eksikti ve test dosyası eski yolu içe aktarıyordu → düzeltildi.)

- **Aralık 2026 (10B):** `npm test` → **49/49**: geometri (ikili 'solid' başlıklı STL, ASCII STL, dörtgen/negatif indisli OBJ, birimli 3MF, döndürme, hacim). Döndürmeli sınır kutusu three.js `Box3` ile 6 yönelimde karşılaştırıldı (en büyük fark 0,005 mm). Migration 014 temiz PostgreSQL 16'da (Supabase rolleri/`auth.uid()` taklidiyle) iki kez çalıştırıldı: ağırlık sıkıştırma (5→60, 900→200, 150 korunur), dosya değişince geometri sıfırlanır, kullanıcı geometri/`verified` yazamaz, alıcı makine ekleyemez, başkasının makinesi görünmez, geçersiz tabla reddedilir. Web `tsc` + `next build` (sahte env) + yeni dosyalarda `eslint` temiz. **Çalıştırılmadı:** `/api/models/geometry` ve `/api/quote` gerçek Supabase'e karşı (depodan indirme, profil/makine sorguları) — canlıda denenmeli.

- **Aralık 2026 (10E, teslim tarihli sipariş):** `npm test` → **57/57** (acil fark, `planCart` sepet planlaması + koli sayısı, `splitPrinterEarnings` — parti toplamı tek yazıcılı hesapla aynı, yuvarlama artığı son partide). Migration 015 temiz PostgreSQL 16'da (008 politikaları + Supabase rolleri taklidiyle) iki kez çalıştırıldı: eski tek-UNIQUE kalktı, aynı siparişe birden çok parti eklenebiliyor, `offered` durumu kabul ediliyor; **tetikleyici:** yazıcı `available→claimed` ve `claimed→printing` yapabiliyor, kendi işini `done`/`available` yapamıyor (hata), teklif edilen satırı kendine alamıyor (RLS: 0 satır), service-role `done` yapabiliyor. Web `tsc` + `next build` (sahte env) temiz; yeni/değişen dosyalarda yeni `eslint` hatası yok (önceden var olanlar duruyor). **Çalıştırılmadı:** `/api/cart/quote`, `payment/init` (tarihli), callback'in parti açması, teklif kabul/ret/yeniden atama, parti kargolama ve teslim onayı gerçek Supabase'e karşı; sepet ve yazıcı paneli arayüzü tarayıcıda görülmedi.

- **Aralık 2026 (mobil toplu sipariş + görsel dil):** mobil `tsc` temiz (yalnız bilinen `global.css` hatası), `npx expo export --platform ios` ile paket hatasız derlendi, TR/EN anahtarları eşit. **Görülmedi:** bu ortamda `react-native-web` yok, mobil ekranlar ekranda/cihazda denenmedi; `/api/cart/quote` ve tarihli `payment/init` mobilden gerçek sunucuya karşı çağrılmadı.

- **Aralık 2026 (Expo SDK 58):** mobil `tsc` temiz (artık `global.css` hatası da yok), `expo export --platform ios` hatasız; web `tsc` + `next build` React 19.3 ile temiz; `npm test` 57/57. `npm ls`'te kalan peer uyarıları yalnız `expo-three` → `@expo/browser-polyfill`'den (önceden de vardı). **Cihazda denenmedi.**

## 2. Hiç çalıştırılmadı / senin doğrulaman gerekenler (cihaz ve canlı)
- [ ] **015 + deploy sonrası uçtan uca (test kartı):** (1) iki yazıcı hesabı makine girsin; (2) bir modelden 30+ adet sepete ekle, ödeme adımında 3/5 gün seç → koli/acil fark/toplam görünsün, yetişmeyen sürede "en erken" önerisi çıksın; (3) öde → `print_jobs`'ta partiler `offered`; (4) bir yazıcı kabul, diğeri ret → ret edilen parti başka yazıcıya ya da havuza düşsün; (5) partiler ayrı ayrı foto + kargo → sipariş ilk kargoda `in_print`, sonuncuda `shipped`; (6) teslim onayı → her yazıcının cüzdanında kendi partisi + kargo payı. Standart (süre seçmeden) sipariş eskisi gibi çalışmalı.
Claude bunları çalıştıramaz (cihaz, canlı Supabase/Vercel, PayTR hesabı gerekir).
- [x] **011** ve **012** canlıda; `security_audit.sql` sorgu 1 hepsi `true`, sorgu 3'te telefon/bakiye/IBAN yok (Aralık 2026). Aynı denetimde 013/014/015 kontrolleri `true` — 014 ilk denemede eksik kalmıştı (`printer_machines` yoktu), yeniden çalıştırılınca tamamlandı.
- [ ] **Faz 9 derlemesi:** `npm run build` (ya da Vercel preview) temiz mi; `CartDrawer.tsx` yaması yapıldı mı
- [ ] **PayTR test ödemesi** (web + mobil; başarılı/başarısız), sipariş birkaç saniyede `paid`, yazıcı işi, e-posta; iade (admin → İadeler)
- [ ] **Mobil toplu sipariş (Expo Go):** model detayında adet −/+ ve 10/50/100 kademeleri, "N adet daha" ipucu, fiyat dökümü açılıp kapanıyor; sepete adetle ekleniyor; sepette adet değişince satır tutarı güncelleniyor; teslim süresi 3/5 gün seçilince koli, acil fark ve tahmini teslim tarihi görünüyor, yetişmeyen sürede "N gün seç" çalışıyor; tarihli siparişle ödeme açılıyor; ödeme başarısızsa "Tekrar dene" aynı teslim süresiyle açılıyor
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

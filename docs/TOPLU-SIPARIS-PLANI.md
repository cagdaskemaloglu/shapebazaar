# Toplu Sipariş Odağına Geçiş — Hazırlık ve Plan

> Aralık 2026 · Durum: **kararlar verildi (`DECISIONS.md` → "Toplu sipariş odağı"), Aşama A + adet + planlama motoru kodlandı; B (geometri, makine profili) ve D'nin teslim süresi kontrolü kodlandı.** §4'teki sorular varsayılanlarla kapatıldı; muhasebe onayı (KDV oranı) bekliyor. Bu dosya proje incelemesinin bulgularını,
> notlardaki her maddenin koddaki karşılığını ve onaylanması gereken kararları içerir.

## 0. Hedef (kullanıcı notlarından)
- Sitenin ana odağı **toplu sipariş**: *Modelini yükle → adet ve teslim süresini gir → ülke genelinde yüzlerce yazıcı senin için çalışsın → sistem onaylar, siparişin teslim edilir.*
- Sistem siparişi **teslim aciliyetine göre** en mantıklı yazıcı ortaklarına **bölerek** ürettirir.
  Örnek: 30 adet / 3 gün → en az 1 üretim günü + 2 kargo günü; tablaya sığan adet dikkate alınır.
- **Bireysel kullanıcılar ve tekli siparişler korunur** (katalogdan 1 adet = toplu akışın özel durumu).
- Yazıcı kazancı: satış bedelinden %10 platform komisyonu ve %30 KDV düşülür, kalan yazıcıya.
- Ödeme altyapısı **PayTR** (iyzico reddetti).
- Hata: baskı fotoğrafı büyütülüp sağ üstteki ✕ ile kapatılınca kendiliğinden tekrar açılıyor.

## 1. İnceleme bulguları (mevcut durum)

### 1.1 Toplu siparişin önündeki yapısal engeller
| Konu | Bugün | Toplu sipariş için gereken |
|---|---|---|
| Adet | **Hiçbir yerde adet yok** (`CartItem`, `priceCart`, `order_items`) — her kalem 1 adet | `order_items.quantity` + fiyat motorunda adet |
| Sipariş ↔ iş | `print_jobs.order_id` **UNIQUE**: 1 sipariş = 1 yazıcı işi = 1 yazıcı | Sipariş → N **parti** (batch); her parti ayrı yazıcıya, ayrı adetle |
| İş dağıtımı | **Çekme (pull)**: yazıcı havuzdan kendisi alır (`PartnerDashboardClient.claimJob`, istemci 2 günlük `deadline` yazıyor) | **Atama (push)**: sistem kapasite/aciliyete göre teklif eder, yazıcı kabul eder; süre dolunca yeniden atanır |
| Teslim süresi | Siparişte teslim tarihi yok; `print_jobs.deadline` sadece "işi bırakma" zamanlayıcısı | `orders.due_date`, partiler için üretim bitişi + kargo süresi |
| Yazıcı kapasitesi | Yazıcı ortağında makine bilgisi yok (sadece `region`, `shop_*`) | Yazıcı sayısı, tabla ölçüsü, malzeme/renk, günlük çalışma saati, şehir |
| Model geometrisi | `weight_grams` ve `dimension_x/y/z` **elle, isteğe bağlı** girilir | Dosyadan **otomatik** sınır kutusu + hacim → gram; sunucuda hesaplanmalı (altın kural 1) |
| "Modelini yükle" | Yükleme = tasarımcının katalog modeli, admin yayın onayı gerekir | Alıcının **özel** (katalogda görünmeyen) modeli; dosyası yalnız atanan yazıcılara açılır |
| Kargo | Sipariş başına sabit 150 TL, tek koli | Parti başına koli; birden fazla takip numarası |
| Fotoğraf kuralı | Her ürün için ≥2 foto (`evaluatePrintPhotoGate`, order_item bazlı) | Parti bazlı (her yazıcı kendi partisi için) |
| Teslim onayı | Sipariş başına tek "Teslim Aldım" → kazanç dağıtımı | Parti/koli bazlı teslim veya tüm partiler gelince toplu onay |

### 1.2 Yazıcı kazancı — bugün yanlış hesaplanıyor
`apps/web/src/app/api/orders/confirm-delivery/route.ts`:
- Yazıcıya `orders.total_amount × 0.15` yazılıyor. `total_amount` **kargo ve tasarım ücreti dahil** toplam.
  Örnek: 50 g PLA ücretsiz model → ürün 110 TL + kargo 150 TL = 260 TL → yazıcıya **39 TL**; filament + işçilik maliyeti (100 TL) bile karşılanmıyor, kargoyu da yazıcı ödüyor.
- Tasarımcıya `model_price × 0.90`.
- Oranlar route içinde sabit; `packages/shared` fiyat motoruyla bağlantısız ve testsiz (altın kural 6).
- Kazanç satır başına değil sipariş başına; çok yazıcılı siparişte bölünemiyor.

### 1.3 PayTR geçişi — web ödemesi şu an çalışmaz
- Sunucu (`api/payment/init`) PayTR'a göre `paymentUrl` döndürüyor, mobil (`app/checkout.tsx`) buna uygun.
- **Web `components/cart/CartDrawer.tsx` hâlâ iyzico'nun `checkoutFormContent`'ini bekliyor** → web'de her ödeme "İyzico form içeriği alınamadı" hatası verir. `PAYTR-KURULUM.md` §2.3 yaması uygulanmamış.
- `apps/web/src/lib/iyzico.ts` ve `iyzipay` bağımlılığı hâlâ duruyor.
- Toplu siparişte yüksek tutar: PayTR tek işlem limitleri, kurumsal müşteri için **havale/EFT** ve **kurumsal fatura (VKN, vergi dairesi)** ihtiyacı netleştirilmeli.

### 1.4 Fotoğraf ✕ hatası
- **Web, ürün sayfası (`components/models/PrintPhotoGallery.tsx`)**: ✕ `stopPropagation` + `close()` yapıyor; statik incelemede yeniden açma yolu görünmüyor.
- **Mobil (`apps/mobile/components/PrintPhotoStrip.tsx`)**: önceki düzeltme (açık/kapalı ile sıra ayrı state) kodda var ama ROADMAP'e göre **cihazda test edilmedi**. Olası kalan nedenler: iOS'ta ✕'e dokunuşun modal kapanırken alttaki küçük resme (`Pressable onPress={openAt}`) "geçmesi", veya ekran odak değişiminde yeniden mount.
- Admin ve yazıcı panelinde büyütme yeni sekmede açılıyor (`<a target="_blank">`), ✕ yok.
- → **Hangi ekranda / platformda** olduğu bilinmeden kesin düzeltme yapılmamalı (bkz. §4 soru 5).

## 2. Hedef mimari (öneri)

### 2.1 Akış
```
Alıcı: model yükle (veya katalogdan seç) → malzeme/renk/ölçek/dolgu → ADET + TESLİM TARİHİ
   → anlık TEKLİF (fiyat + "X tarihinde teslim mümkün" / "en erken Y") → öde (PayTR / havale)
Sistem (ödeme bildirimi sonrası): siparişi PARTİLERE böl → uygun yazıcılara TEKLİF et (kabul süresi, ör. 2 saat)
   → kabul etmeyen/süresi dolan parti başka yazıcıya → üretim → foto onayı → kargo (parti başına takip no)
Alıcı: koliler gelir → teslim onayı → kazançlar parti bazında yazıcılara + tasarımcıya
```
Tekli sipariş aynı motoru kullanır: adet = 1, tek parti, mevcut havuz davranışına yakın.

### 2.2 Planlama motoru (`packages/shared/src/production/` — saf fonksiyonlar + birim test)
Girdiler: model sınır kutusu (mm) × ölçek, parça gramajı, adet, teslim tarihi, alıcı şehri; yazıcı profilleri.
1. **Tablaya sığan adet** (`unitsPerPlate`): `floor((tablaX + boşluk) / (x + boşluk)) × floor((tablaY + boşluk) / (y + boşluk))`, 90° döndürülmüş yerleşim de denenir; `z > tablaZ` ise o yazıcı uygun değil.
2. **Plaka süresi** (`plateHours`): plaka başı gram ÷ yazıcı verimi (g/saat, malzemeye göre) + plaka hazırlık süresi. (İlk sürümde gram tabanlı tahmin; ileride dilimleyici/G-code ile gerçek süre.)
3. **Üretim penceresi**: `teslim tarihi − kargo günü(şehir çiftine göre, varsayılan 2) − güvenlik payı`. 3 günlük siparişte = 1 üretim günü.
4. **Yazıcı günlük kapasitesi**: `floor(üretim saati / plateHours) × unitsPerPlate × makine sayısı − mevcut yük`.
5. **Dağıtım**: uygun yazıcılar (malzeme/renk eşleşmesi, kapasite, onay, güvenilirlik puanı, alıcıya yakınlık) sıralanır; adet **tam plakalar halinde** paylaştırılır (yarım plaka israfı en aza), mümkün olan en az yazıcıya (kargo/koli sayısı ↓).
6. **Fizibilite**: kapasite yetmiyorsa teklif "en erken teslim: Y" döner; sipariş kabul edilmeden önce gösterilir ("Sistem onaylar").

Örnek (30 adet, 3 gün): tablaya 9 adet sığıyor, plaka 4 saat, günde 16 üretim saati → yazıcı başına günde 4 plaka = 36 adet ≥ 30 → **tek yazıcı, 4 plaka** (3 tam + 1 kısmi); kapasitesi dolu ise 2 yazıcıya 18 + 12.

### 2.3 Veritabanı değişiklikleri (taslak, migration 013+)
- `printer_machines` (yazıcı ortağının makineleri: model, tabla x/y/z, malzemeler, adet, aktif) ve `printer_profiles` (şehir, günlük çalışma saati, kargo çıkış saati, güvenilirlik). Yazma: kullanıcı kendi satırlarını; onay/güvenilirlik yalnız service-role.
- `models`: `bbox_x/y/z_mm`, `volume_cm3`, `geometry_source` (`auto`/`manual`), `visibility` (`public`/`private`), `owner_id` (alıcının özel modeli).
- `orders`: `due_date`, `order_type` (`single`/`bulk`), `quote_snapshot` (jsonb: planlama sonucu ve fiyat dökümü), kurumsal fatura alanları.
- `order_items.quantity` (varsayılan 1, CHECK > 0).
- `print_jobs`: `order_id` UNIQUE kaldırılır; `order_item_id`, `quantity`, `plates`, `offered_to`, `offer_expires_at`, `due_at`, `ship_by`, `tracking_number`, `cargo_company` eklenir. **Kırıcı değişiklik:** ödeme callback'i (`upsert … onConflict: order_id`), fotoğraf kuralı, kargo, teslim onayı, cron, hesap silme raporu (009) birlikte güncellenmeli → deploy sırası `DATABASE.md` §5'e yazılacak.
- Yazıcının `print_jobs` üzerindeki doğrudan UPDATE yetkisi (bugün istemci `deadline` yazabiliyor) kaldırılıp kabul/ret/ilerleme service-role API'lerine taşınır.

### 2.4 Kazanç (karar sonrası `packages/shared/src/pricing/earnings.ts`, test zorunlu)
Tek fonksiyon: satır/parti satış bedeli → `{ kdv, platformFee, designer, printer, shipping }`; `confirm-delivery` bunu kullanır.
Kargo ücreti ayrı: kargoyu yazıcı ödüyorsa (anlaşmalı kargo değilse) yazıcıya geri yazılmalı.

### 2.5 Konumlandırma (web)
- Ana sayfa kahramanı: "Modelini yükle → adet + teslim tarihi → teklif" formu; ikincil yol "Katalogdan tek ürün sipariş et".
- Yeni sayfalar: toplu sipariş/teklif, sipariş takip (parti ve koli bazında ilerleme), kurumsal.
- `how-it-works`, `about`, yasal metinler ve **tüm i18n anahtarları** (tr/en eşit) güncellenir.
- Mobil v1 alıcı uygulaması: toplu sipariş ilk aşamada web'de; mobil sonra.

## 3. Önerilen aşamalar
| Aşama | İçerik | Bağımlılık |
|---|---|---|
| **A — Acil düzeltmeler** | Web `CartDrawer` PayTR yaması + iyzico temizliği; fotoğraf ✕ hatası; kazanç formülünün `packages/shared`'a taşınıp testlenmesi | soru 1–2, 5 |
| **B — Veri temeli** | Adet (`quantity`), model geometrisinin dosyadan otomatik hesabı, yazıcı makine/kapasite profili (yazıcı panelinde form) | A |
| **C — Teklif motoru** | `packages/shared/src/production` (tabla yerleşimi, plaka süresi, fizibilite, adet+aciliyet fiyatı) + testler | B |
| **D — Toplu sipariş akışı (web)** | Özel model yükleme, adet/tarih, anlık teklif, ödeme, kurumsal fatura | C |
| **E — Dağıtım motoru** ✅ (Aralık 2026, 015) | Sipariş → partiler, teklif/kabul/yeniden atama cron'u, parti bazlı foto/kargo/teslim/kazanç; sepette teslim süresi seçimi | D, migration |
| **F — Konumlandırma** | Ana sayfa, metinler, i18n, SEO, sonra mobil | D |

## 4. Karar bekleyen sorular
1. **Kazanç formülü:** "satış bedeli" neyi kapsıyor (baskı ücreti mi, tasarım ücreti de mi, kargo?) ve KDV nasıl düşülecek?
   - (a) Brüt − %10 − %30 → yazıcıya %60 (1000 TL → 600 TL)
   - (b) KDV dahil fiyattan KDV ayrıştırılır, sonra %10 → 1000 / 1,20 = 833,33 → −%10 → 750 TL
   Türkiye'de genel KDV oranı %20; "%30" stopaj/gelir vergisi payı da içeriyor olabilir — muhasebeciyle netleştirilmeli. Tasarımcı payı (%90) aynı kalacak mı?
2. **Kargo:** kargoyu kim ödüyor/anlaşmalı kargo var mı? Çok yazıcılı siparişte alıcıdan koli başına mı, sabit mi ücret alınacak?
3. **Toplu fiyat:** adet indirimi ve acil teslim farkı olacak mı (ör. 3 gün = +%X, 7+ gün = standart)?
4. **Atama modeli:** sistem yazıcıya iş **atasın** (kabul/ret süresiyle) mi, yoksa havuz devam edip sistem sadece öneri mi yapsın?
5. **Fotoğraf hatası:** hangi ekranda (ürün sayfası / sipariş detayı / admin) ve hangi platformda (web tarayıcı mı, iPhone Expo Go mu)? Mümkünse kısa ekran kaydı.
6. **Özel modeller:** alıcının yüklediği model katalogda hiç görünmesin mi, admin onayı gerekmeden mi sipariş edilebilsin? Fikri mülkiyet/sorumluluk metni gerekir.
7. **Kurumsal ödeme:** havale/EFT ve kurumsal fatura gerekiyor mu? PayTR tek işlem üst limiti ne?
8. **Kalite kontrol:** toplu partide ≥2 foto kuralı parti başına mı yeterli?

# Karar Günlüğü

> Neden böyle yaptık? Yeni bir karar alınca buraya ekle (tarih · karar · gerekçe · etkilediği yer). Ekim 2026'ya kadar olanlar.

## Ürün ve kapsam
- **Mobil v1 yalnızca alıcı akışı + profil.** Tasarımcı, yazıcı, admin ve cüzdan araçları web'de. *Gerekçe:* kapsamı küçük tutmak; mağaza incelemesini kolaylaştırmak. Mobilde tasarımcı/yazıcı hesaplarına "Web panelini aç" kartı çıkar.
- **Mobilde 3MF desteklenmez** (yalnız STL/OBJ). *Gerekçe:* RN'de `DOMParser`/`JSZip` yok. `three@0.162.0` ve `nativewind@4.1.23` sabit (yükseltme Expo SDK'yı bozabilir).
- **Ürün kartındaki "3D" yüz, modelin render görselidir; kartlarda gerçek viewer yok.** Etkileşimli viewer yalnız detay sayfasında. *Gerekçe:* kart başına WebGL bağlamı sayfayı ağırlaştırır.

## Fiyat
- **Fiyat sunucuda yeniden hesaplanır** (`priceCart`); tasarım ücreti ve ağırlık DB'den okunur. İstemci toplamı farklıysa `409 PRICE_CHANGED` (tolerans ₺1). *Gerekçe:* istemciye güvenilmez; sahte `designPrice` tasarımcı kazancını şişirirdi.
- **Para birimi kuruş (tamsayı) üzerinden toplanır.** *Gerekçe:* ödeme sağlayıcısının "sepet toplamı tutmuyor" hatasını ve kayan nokta hatasını önler.
- **Ağırlığı kayıtlı olmayan model 50 g sayılır** (web/mobil/kart/sunucu aynı: `resolveWeightGrams`). *Gerekçe:* web `50`, mobil `0` kullanıyordu → aynı model iki farklı fiyat.
- **"Reçine" fiyat tablosuna eklendi** (₺1400/kg). *Gerekçe:* anahtar `Resin` idi, arayüz `Reçine` gönderiyordu → PLA fiyatına düşüyordu.
- **Kartta "baskı ücreti"** = varsayılan ayarlarla (PLA · %100 · %25 dolgu) baskı + komisyon, kargo hariç; kart = detay = sepet tutarı.
- **Medya çerçevesi 4:3, `contain`.** *Gerekçe:* iPhone fotoğraf oranı; ürün kesilmeden görünür (baskı kalitesini görmek önemli).

## Ödeme
- **iyzico → PayTR (iFrame API).** *Gerekçe:* iyzico canlı başvurusu reddedildi. Tek çekim (taksit kapalı) → tahsil edilen tutar sipariş tutarına eşit.
- **Ödemenin kesin sonucu = PayTR bildirimi** (callback); success/failed sayfaları sadece arayüz. Bildirim idempotent, hash doğrulamalı; geçici hatada `OK` dönülmez.
- **Eksik tutar tahsil edilirse sipariş ödenmiş sayılmaz** → iptal + `refund_pending`. İptal edilmiş siparişe gelen ödeme de `refund_pending`.
- **Mobilde ödeme adresi ana belge olarak WebView'e yüklenir** (iframe değil). *Gerekçe:* alt çerçeve gezintileri `onShouldStartLoadWithRequest`'e düşmez.
- **Web'de tam sayfa yönlendirme** (iframe değil): ok/fail sayfası iframe içinde açılmasın.
- **İade PayTR iade API'siyle admin panelinden** (`refund_pending` listesi), kısmi iade mümkün.
- **Para platformda toplanır, cüzdan/çekim sistemi var.** Pazaryeri/split ödeme ve mevzuat uyumu **açık konu** (PayTR + muhasebeci).

## Yazıcı akışı ve fotoğraf
- **Kargo bilgisi girmeden önce her ürün için ≥2 fotoğraf yüklenmiş VE ≥2'si admin tarafından onaylanmış olmalı** (en fazla 5 yüklenir). *Gerekçe:* uzaktaki yazıcının modeli düzgün basıp basmadığını admin görsün. Kural ortak fonksiyonda (`evaluatePrintPhotoGate`) — sunucu ve arayüz aynı.
- **Zorunluluk yalnız 008'den sonra açılan işlerde** (`photos_required`); eski işler fotoğrafsız kargolanabilir (isteğe bağlı yükleyebilir).
- **Silinen/reddedilen fotoğraf kalıcı silinir** (dosyasıyla); `rejected` durumu yok.
- **Ürün başına tek vitrin fotoğrafı, admin seçer**; kartta sol üstte mini buton → basınca görsel çevrilir, buton "3D"ye döner. Diğer onaylı fotoğraflar ürün sayfasında galeri. Admin sonradan vitrini değiştirebilir/onayı kaldırabilir/silebilir.
- **Fotoğraflar sunucudan yüklenir** (`/api/partner/photos`), tarayıcı 1600/640 px JPEG'e küçültür (EXIF atılır). Bucket herkese açık, adlar UUID.
- **Yazıcı hesabı silinse de yayınlanmış fotoğraflar kalır**, hesapla bağı kopar (`printer_id` NULL).
- **Admin model silebilir** (Katalog sekmesi); devam eden siparişi (paid/in_print/printed/shipped, yeni pending) varsa **silinemez**. Tasarımcının kendi silmesi de aynı kuralla DB tetikleyicisinde korunur.

## Cüzdan / çekim
- **Çekim talebinde bakiye düşülür** (`request_withdrawal`), reddedilirse iade edilir; `paid`/`rejected` son durumdur. Eski talepler (`balance_held=false`) için iade yok. Min ₺50, IBAN mod-97 doğrulaması. Ödeme banka havalesiyle **elle**.
- **Kazanç yalnız teslim onayında dağıtılır** → kargodaki siparişi olan tasarımcı/yazıcı hesabı silinemez.

## Hesap silme (Apple 5.1.1(v) zorunluluğu)
- Uygulama içi + herkese açık web sayfası (`/account/delete`, Google Data safety için). Aynı API.
- **Engeller:** cüzdan bakiyesi>0 / bekleyen çekim, devam eden alıcı siparişi, üstlenilmiş/teslim bekleyen yazıcı işi, modeli kargodaki tasarımcı, admin hesabı.
- **Eski siparişler saklanır; ad/adres/telefon hesap silindikten 30 gün sonra anonimleştirilir** (cron). *Not:* mesafeli satış/vergi saklama süreleri 30 günden uzun olabilir → **muhasebeci/hukukçu teyidi bekliyor.**
- **Tasarımcı silerse modelleri yayından kalkar; kargolanmamış ödenmiş siparişler iptal edilip iade bekliyor işaretlenir** (kargodakiler engel).
- Silmeyle **cüzdan geçmişi ve çekim kayıtları da** (FK `CASCADE`) silinir; banka dekontu bankada kalır → muhasebe teyidi.

## Güvenlik ve veri
- **Hassas yazmalar service-role**; kullanıcıdan INSERT/UPDATE/DELETE alındı (`orders`, `order_items`, `print_jobs`, `print_photos`, `withdrawal_requests`).
- **Korunan kolonlar tetikleyiciyle**, kolon yetkisi yalnız `print_jobs` ve `profiles.select`'te (canlı şema sapması nedeniyle kolon adına bağımlı olmayan teknik).
- **`profiles` telefon ve bakiye herkese kapalı** (012); `select("*")` yasak; kendi bilgin için `my_profile_private()`.
- **Migration'lar idempotent, temiz PostgreSQL'de iki kez denenir**; canlıda `supabase/checks/*.sql` ile doğrulanır; panelden elle değişiklik yapılmaz.
- **Gizlilik ve çerez metinleri gerçek veri akışına göre yeniden yazıldı** (eski çerez metni olmayan analitik/Stripe'tan söz ediyordu). Yer tutucular (`[ŞİRKET ÜNVANI]`, adres, e-posta, Supabase bölgesi) yayından önce doldurulacak; **Kullanım Koşulları hukukçu gözden geçirmesi bekliyor.**

## Mobil teknik kararlar
- **Kart çevirmesi `Animated` ile değil state + `requestAnimationFrame` ile.** *Gerekçe:* dört farklı Animated yaklaşımında görüntü bir basış geride kaldı/beyaz kaldı; animasyon kareleri ekrana yansımadı.
- **3D viewer:** dünya eksenli (trackball) döndürme + eylemsizlik, genişliğe oranlı hassasiyet, oransal pinch zoom, kayıtlı başlangıç yönelimi x/y/**z** (web ile aynı), seçilen renk modele uygulanır (`colorHex`).
- **Fotoğraf görüntüleyici:** açık/kapalı durumu ile aktif sıra **ayrı** state (kaydırma olayı kapalıyken yeniden açıyordu).
- **Ürün/sipariş detayı (tabs içinde gizli sekme):** alt çubuk görünür kalır; `backBehavior="history"`; detay ekranları odak kaybedince unmount (GL bağlamı arkada yaşamasın).
- **Dil seçimi kalıcı** (`AsyncStorage`), profilden TR/EN.
- **Google OAuth (Expo Go):** Supabase IP host'lu redirect'i reddeder → dev'de host `127.0.0.1`'e çevrilir; Supabase Redirect URL'leri `exp://**`, `shapebazaar://**`.
- **Profil ekranı:** düzenleme (ad, kullanıcı adı, şehir, hakkında), dil, Siparişlerim, yasal bağlantılar, hesap silme, çıkış. Profil fotoğrafı yükleme ve kayıtlı adresler **ertelendi** (yeni paket/CRUD gerekir).

## Mağaza
- Fiziksel ürün → **IAP değil kart ödemesi** (Apple 3.1.3(e)/3.1.5). Google Play hesabı **kişisel** → 12 test kullanıcısı × 14 gün kapalı test. `eas.json` hazır, `usesNonExemptEncryption: false`.

## Toplu sipariş odağı (Aralık 2026) — ayrıntı: `TOPLU-SIPARIS-PLANI.md`
- **Ana odak toplu sipariş; tekli sipariş aynı motorun "1 adet" hâli.** Katalog ve bireysel akış korunur.
- **Yazıcı kazancı** (`packages/shared/src/pricing/earnings.ts`): yazıcının satış bedeli = satır toplamı − tasarım ücreti × adet (baskı + o kısma düşen komisyon). Bundan **%10 platform komisyonu ve %30 KDV/vergi payı** düşülür, kalan **%60 yazıcıya**. *Gerekçe:* tasarım ücreti yazıcının bedeline katılırsa dağıtılan toplam tahsilatı aşabiliyor (testle güvenceye alındı: dağıtılan ≤ tahsil edilen). Eski formül (`total_amount × %15`, kargo dahil) yazıcının maliyetini karşılamıyordu. Tasarımcı payı değişmedi (%90). *Not:* Türkiye genel KDV oranı %20'dir; "%30" stopaj vb. içeriyorsa oran tek sabitten değiştirilir — **muhasebeci onayı bekliyor.**
- **Kargo:** alıcıdan alınan kargo ücreti, kargoyu gönderen yazıcıya kesintisiz iade edilir (ayrı cüzdan kaydı). Çok yazıcılı siparişte kargo **koli başına** alınacak (dağıtım motoruyla).
- **Adet indirimi** yalnız baskı ücretine: 10+ %5, 50+ %10, 100+ %15. **Acil teslim farkı** (baskıya): 3 gün +%25, 4–5 gün +%10, 6+ gün yok (`planner.ts`; toplu teklif akışında bağlanacak). En kısa teslim **3 gün** (1 üretim + 2 kargo günü); aynı şehirde kargo 1 gün.
- **İş dağıtımı: karma model.** Sistem siparişi tam plakalar hâlinde en az yazıcıya böler ve en uygun yazıcıya **teklif eder** (kabul süresi 2 saat); süre dolarsa sıradaki adaya, aday kalmazsa bölgedeki havuza düşer. Yazıcının `print_jobs`'a doğrudan yazma yetkisi bu aşamada service-role API'lerine taşınacak.
- **Özel modeller:** alıcının yüklediği model katalogda görünmez, admin yayın onayı olmadan sahibince sipariş edilebilir; dosyası yalnız atanan yazıcılara açılır. Kullanım koşullarına fikrî mülkiyet maddesi eklenecek.
- **Kurumsal:** toplu siparişte isteğe bağlı kurumsal fatura (ünvan, VKN, vergi dairesi). Ödeme PayTR kart; PayTR limitini aşan siparişler için havale/EFT (admin onaylı) sonraki aşama.
- **Kalite kontrolü:** ≥2 foto kuralı toplu siparişte **parti başına** (her yazıcı kendi partisi için).
- **Model geometrisi sunucuda, dosyadan** (`packages/shared/src/geometry/mesh.ts`, `/api/models/geometry`): STL (ikili/ASCII), OBJ, 3MF; kayıtlı yönelim (rotation_x/y/z) uygulanır. Ağırlık tahmini = hacim × yoğunluk × 0,45 (standart %25 dolgu doluluk oranı, tahmindir). Tasarımcının girdiği ağırlık **tahminin 0,6–2 katına** sıkıştırılır (dilimleyici değeri girilebilir, fiyatı düşürmek için uydurulamaz); boşsa tahmin yazılır. İstemciler `weight_grams` okumaya devam eder → fiyat her yerde aynı. *Gerekçe:* altın kural 1; planlama ölçü olmadan çalışmaz.
- **Teslim süresi kontrolü** (`/api/quote`): herkese açık; yazıcı kimliği/şehri dönmez, yalnız özet. Yazıcı yükü kaba tahmin: aktif (claimed/printing) iş başına makine başına 8 saat. **Acil teslim farkı henüz tahsil edilmiyor**; teslim tarihli sipariş (E aşaması) ile birlikte fiyata girecek.
- **Teslim tarihli sipariş (E aşaması, 015):** sepette ödeme adımında "Standart" ya da 3/5/7/10/14/21 gün seçilir. Tarihli siparişte sunucu (`lib/planning.ts` › `quoteCart`, sepet ekranı `/api/cart/quote` ve `payment/init` aynısını çağırır) tüm sepeti yazıcı makinelerine göre planlar; yetişmiyorsa en erken günü söyler (alıcı tek dokunuşla seçebilir). Fiyat: baskı ücretine acil farkı (3 gün %25, 4–5 gün %10) + **kargo × koli (farklı yazıcı) sayısı**. Standart sipariş bugünkü gibi (tek iş, bölgesel havuz, tek kargo) → bireysel kullanıcı akışı değişmedi.
- **Partiler ve teklif:** ödeme bildirimi plandaki her parti için bir `print_jobs` satırı açar (`offered`, planlanan yazıcıya, 2 saat kabul süresi, `ship_by` = planlanan kargo günü). Ret ya da süre dolması → partinin TAMAMINI kalan sürede basabilecek, daha önce reddetmemiş yazıcıya yeniden teklif; yoksa bölgesel havuza (`available`) düşer. Kabul/ret yalnız `/api/partner/jobs/offer` (service-role, koşullu güncelleme → çift işlem yok). *Gerekçe:* Vercel Hobby cron'u günde bir kez çalışır; bu yüzden süresi dolan teklifler **yazıcı paneli açıldığında da** (`partner/jobs/list`, 10 adede kadar) işlenir. Vercel Pro'ya geçilirse `reset-print-jobs` saatlik yapılmalı.
- **Parti başına kargo/foto/kazanç:** fotoğraf şartı ve dosya indirme partinin satırıyla sınırlı; kargo bilgisi partiye yazılır, sipariş tüm (iptal edilmemiş) partiler kargolanınca `shipped` olur (o zamana dek `in_print`; takip alanında tüm numaralar virgülle). Teslim onayında her yazıcı kendi partisinin payını alır (`splitPrinterEarnings`: satır kazancı adet oranında, kargo iadesi koliler arasında eşit; toplam tek yazıcılı hesapla aynı, testli). Yalnız `done` partiler ödenir.
- **Yazıcının tarayıcıdan durum değiştirmesi sınırlandı (015 tetikleyicisi):** yalnız üstlenme ve baskıya alma. Aksi hâlde yazıcı PostgREST'le kendi partisini kargosuz/fotoğrafsız `done` yapıp diğer partiler kargolanınca kazanç alabilirdi (altın kural 1).
- **Yazıcı panelindeki kazanç tahmini** eski `toplam × %15` yerine teslim onayındaki formülle (`calcItemEarnings`) gösterilir.
- **Ana sayfa = toplu sipariş tanıtımı (F aşaması, ilk tur):** `/` artık katalog değil, toplu siparişin işleyişini anlatan sayfa (`components/landing/LandingPage.tsx`, sunucu bileşeni): hero + temsili sipariş planı, 4 adım, planlama motoru (30 adet / 3 gün örneği), şeffaf fiyat tablosu, güvenceler, bireysel siparişler için popüler modeller, yazıcı/tasarımcı kartları. Fiyat tablosu oranları `packages/shared` sabitlerinden okunur (oran değişince sayfa da değişir). Rakam iddiası yalnız sistemin gerçek sınırları (en kısa 3 gün, 1.000 adet, %15 indirim); yazıcı sayısı gibi doğrulanamayan rakamlar kullanılmadı.
- **Katalog `/catalog`'a taşındı.** `/models` eskiden ana sayfaya **kalıcı (308)** yönlendiriyordu; tarayıcılar 308'i önbelleğe aldığı için katalog `/models`'a geri alınmadı. `/models` artık `/catalog`'a **geçici (307)** yönlendirir; tüm iç bağlantılar ve sitemap güncellendi.
- **Yazı tipi: Geist (Sans + Mono, `geist` paketi, kendi sunucumuzdan).** Sistem fontu yerine; teknik/üretim hissi, rakamlar ve etiketler için mono. Google Fonts'a derleme anında bağımlılık yok. Türkçe karakterleri kapsar.
- **Görsel dil:** marka turuncusu (#FF6B35) tek vurgu rengi; "Nasıl Çalışır" sayfasındaki markaya uymayan mavi şerit ve tekrar eden bölümler kaldırıldı. Bölüm başlıklarının üstünde mono, büyük harfli küçük etiket.
- **Model detay sayfası toplu siparişe göre sıralandı:** adet seçimi malzemeden önce; adet kademeleri (`VOLUME_DISCOUNT_TIERS`) tek tıkla seçilir ve "N adet daha → %X" ipucu gösterilir; fiyat "adet başı · kargo hariç", ayrıntı açılır fiyat dökümünde. Kanıtlanmamış güven iddiaları ("KDV dahil", "kalite garantisi") kullanılmaz; rozetler yalnızca var olan özellikleri anlatır (güvenli ödeme, fotoğraflı kalite kontrolü, tarihli teslim).
- **3D görüntüleyici:** tema algılaması sahneyi yeniden kurduğunda yüklenmiş model yeni sahneye taşınır ve kamera yeniden oturtulur (önceden sahne boş kalabiliyordu).
- **Mobil görsel dil:** web ile aynı düzen ve renkler; Geist yüklenmedi (yeni yerel font varlığı + `expo-font` bağımlılığı Expo Go/sürüm riskini artırır), mono etiketler sistem mono fontuyla (iOS Menlo, Android monospace). Seçili seçenek dolu turuncu değil, turuncu çerçeve + açık zemin. Ortak parçalar `apps/mobile/components/ui.tsx`.
- **Mobil tarihli sipariş:** sepet teklifini sunucudan alır (web ile aynı `/api/cart/quote`), seçilen süre ve görülen toplam ödeme ekranına parametreyle gider; sunucu yine her şeyi yeniden hesaplar. Ödeme başarısız olup "tekrar dene"ye basılırsa aynı parametreler korunur (parametresiz açılsa sessizce standart siparişe düşerdi).
- **Mobil Expo SDK 58'e yükseltildi (Aralık 2026).** Telefondaki Expo Go SDK 58 istiyor; yükseltme kullanıcının yerel kopyasında yapılmıştı (commit'lenmemişti), `yerel-yedek` dalından alındı. RN 0.88.1, React 19.3.0 — web de 19.3.0'a çekildi çünkü monorepo'da RN kökteki `react`'i görüyor (sürümler tek olmalı). reanimated 4.7.1 / worklets 0.13.0 sabit. `three` 0.162.0 ve `nativewind` 4.1.23 pinleri korunuyor.
- **`yerel-yedek` dalındaki alternatif toplu sipariş tasarımı (1–10.000 adet, `tier_min_quantity`, `designer_fee_factor`, `bulkPricing`/`payouts`) alınmadı:** yeni dosyaları ve migration'ı commit'te yoktu, canlı veritabanı main'deki 013–015 ile kurulu. Yalnız siparişlerde adedin gösterilmesi (web sipariş takibi, admin, mobil sipariş detayı) alındı.
- **Platform amacı (Aralık 2026, kullanıcı):** dünya çapındaki modeller lisanslı olarak, alıcının kendi ülkesindeki yazıcı sahiplerince basılıp teslim edilir (küresel katalog, yerel üretim). Footer ve ana sayfa rozetindeki "Türkiye geneli" ifadeleri bu dile çevrildi; operasyon bugün Türkiye'de olduğu için ülke sayısı/kapsam iddiası yazılmaz. Hakkımızda'daki "Türkiye'den başlayarak küresel" vizyonu bununla uyumlu, korundu.
- **Formlar tek sayfa (kullanıcı tercihi):** web sepet çekmecesi (ürünler → teslim süresi → adres → tek "Güvenli Öde"), model yükleme (01 Dosya · 02 Detaylar · 03 Lisans ve fiyat; ayrı önizleme adımı yok, eksik zorunlu alanlar düğmenin üstünde listelenir) ve yazıcı ortağı başvurusu (tanıtım + form aynı ekranda) adımsız. Sepette teklif artık "ödeme adımına geçişte" değil, sepet/şehir değişince (500 ms bekleyerek) yenilenir. Mobil sepet zaten tek sayfaydı. Kullanılmayan adım metinleri çeviri dosyalarından silindi; başvuru sayfasındaki sabit metinler çeviriye taşındı.
- **`.expo/` klasörleri git'ten çıkarıldı:** Expo kayıt dosyasına bir Supabase gizli anahtarı düşmüştü; GitHub push koruması yakaladı, anahtar hiçbir commit'te yayımlanmadı.
- **Fotoğraf görüntüleyici:** kapanıştan sonraki 600 ms içinde gelen açma istekleri yok sayılır (✕ dokunuşunun alttaki küçük resme geçip görüntüleyiciyi yeniden açması).

## Faz A sprinti (Aralık 2026) — ayrıntı: `STARTUP-PLANI.md`
- **Model dosyaları özel; görüntüleyici imzalı adresle.** Lisanslı katalog vaadi, ücretli dosyanın herkese açık bir adreste durmasıyla bağdaşmaz. Ara çözüm olarak 10 dakikalık imzalı adres seçildi (bugün çalışan görüntüleyiciyi değiştirmeden); kalıcı çözüm sunucuda üretilen hafif/filigranlı önizleme (Faz E).
- **Kazanç dağıtımı tek veritabanı işleminde.** Tutar hesabı TypeScript'te kalır (`earnings.ts`, testli, istemci–sunucu ortak); yazma ve durum geçişi SQL fonksiyonunda. Her kazancın `payout_key`'i (`print:<parti>`, `ship:<parti>`, `design:<kalem>`) tekildir.
- **Fiyatlar her dilde ₺.** Tahsilat TL olduğu için İngilizce sayfada sabit kurla $ göstermek yanıltıcıydı (e-postada farklı, sayfada farklı kur vardı). Çoklu para birimi gerçek bir modelle (Faz E) gelecek.
- **Admin "toplam gelir" yerine "Brüt satış (GMV)".** Platformun geliri komisyondur; GMV = ödenmiş ve iptal/iade edilmemiş siparişlerin toplamı, tüm tablodan.
- **İletişim formu otomatik yanıt göndermez.** Formdaki adres doğrulanmadığı için otomatik yanıt, alan adımızdan isteğe bağlı adrese e-posta göndermeye dönüşüyordu.
- **CI'da lint şimdilik engellemez** (eski dosyalarda ~70 hata); yeni/değişen dosyalar lint temiz tutulur. Borç Faz B'de kapanınca engelleyici yapılacak. → Faz B'de kapandı, lint engelleyici.
- **Yazıcı üstlenme/baskıya alma sunucuya taşındı (021, Aralık 2026).** Tarayıcı `deadline` yazabildiği için yazıcı işi süresiz tutabiliyor, bölge kontrolü de yoktu (altın kural 1). Artık süre ve bölge `api/partner/jobs/{claim,start-printing}`'de; kullanıcının `print_jobs` yazma yetkisi kalmadı, 015 tetikleyicisi derinlemesine savunma olarak duruyor. Baskıya almada süre `max(şimdi+48 saat, ship_by)`: eski istemci 48 saat yazıyordu ve teslim tarihli partide planlanan kargo gününden önce işi havuza döndürebiliyordu. İptal/iade edilmiş siparişin işi üstlenilemez (iade akışı işi `failed` yapmıyor).
- **Teklif süresi (2 saat) ile günlük cron uyuşmazlığı bu sprintte çözülmedi:** Vercel Pro (saatlik cron) mı, Supabase `pg_cron` mu kararı kurucuda (STARTUP-PLANI K3).

## Faz B ilk sprint (Aralık 2026)
- **Lisans: beyan + kaynak, doğrulama yok.** Tasarımcı yüklerken özgün / lisanslı / türev seçer; lisanslı ve türevde kaynak adresi ve izin verilen bir lisans (CC0, CC BY, CC BY-SA, ticari lisans, yazılı izin) zorunlu. NC/ND listede yok, çünkü platform satış yapar. Beyan tarayıcıdan gelse de veritabanı tetikleyicisi zorunlu tutar ve zamanı sunucu saatiyle yazar. Lisans türlerinin yeniden tasarımı (K6) avukat kararını bekliyor.
- **Şikâyet giriş gerektirmez; kaldırma admin kararıdır.** Hak sahibi platformda hesabı olmayan biri olabilir. Otomatik kaldırma yok (kötüye kullanılabilir); admin "Kaldır" deyince model yayından iner (silinmez, itiraz olursa geri alınabilir). Tekrar ihlal sayısı panelde görünür; hesap kapatma politikası avukatla yazılacak.
- **Kurumsal fatura sipariş üstünde saklanır ve PII temizliğinde silinmez** (vergi mevzuatı gereği saklama). VKN 10 hane (GİB kontrol basamağı), şahıs şirketi için 11 haneli TCKN kabul edilir. Havale/EFT/proforma bu sprintte yok.
- **CSP iki parçalı:** düşük riskli yönergeler (çerçeveleme, `<base>`, eklenti, form hedefi) hemen uygulanır; kaynak yönergeleri canlıda konsolda doğrulanana kadar report-only. Next.js satır içi betikleri için `'unsafe-inline'` nonce'a geçilene kadar kalır.
- **React Compiler lint kuralları uyarı seviyesinde.** Bu kod tabanında çoğu yanlış alarm (olay işleyicide `Date.now`/ref, hoisted fonksiyon); gerçek hatalar (tipsiz kod, yanlış bağlantı) kapatıldı ve lint CI'da engelleyici.
- **Yazıcı "işi al" işlemi hâlâ tarayıcıdan** (son tarih istemciden, bölge kontrolü yok). Sunucuya taşınması ayrı görev olarak önerildi (SECURITY.md kalan riskler).

## 18 Aralık 2026 — Faz B ikinci sprint
- **Otomatik teslim onayı kargodan 7 gün sonra**, günlük cron (04:00). Açık sorun bildirimi olan sipariş beklemeye alınır; bildirimler yüklenemezse cron hiçbir siparişi onaylamaz (para güvenli tarafta kalır). Onay kaynağı `delivery_confirmed_by` (buyer/auto) olarak saklanır. Kazanç dağıtımı alıcı onayıyla aynı fonksiyondan (`lib/deliveryPayout.ts` → `payout_order_delivery`).
- **Sorun bildirme penceresi:** kargolanmış ya da teslimden sonraki 30 gün; sipariş başına tek açık bildirim; fotoğraflar özel bucket. İade kararı şimdilik admin'in elle iade akışıyla (otomatik iade yok).
- **Mesafeli satış onayı sürümlü:** `DISTANCE_SALES_VERSION` (shared) metin değişince artırılır; eski sürümle gelen ödeme isteği 400 `LEGAL_VERSION_CHANGED` (alıcı yeni metni görüp yeniden onaylar). Siparişe sürüm + sunucu saati yazılır; metnin kendisi repo'daki sürümdür.
- **Gecikme e-postası sipariş başına bir kez** (`delay_notified_at` önce koşullu yazılır, sonra e-posta → çift gönderim yok; e-posta başarısızsa tekrar denenmez, admin özeti yine görür). Standart sipariş için vaat: ödemeden 5 gün içinde kargo.
- **Take rate tanımı:** (teslim edilen sipariş tutarı − bu siparişler için cüzdanlara yazılan kazanç) ÷ teslim edilen tutar. Kargo yazıcıya geçtiği için platform payının içinde değildir. PayTR komisyonu düşülmez (brüt take rate).
- **CSP tek başlık, uygulanıyor.** Report-only aşaması canlı taramayla kapatıldı. Yeni dış kaynak eklemek `next.config.ts` değişikliği gerektirir (bilinçli sürtünme).
- **Cron yetkisi `isCronRequest`:** `CRON_SECRET` tanımlı değilse cron route'ları her isteği reddeder (önceden "Bearer undefined" geçiyordu).
- **Cüzdan farkı silinmez, deftere işlenir:** admin test hesabındaki kayıtsız 71,85 ₺ (016 öncesi, kaynağı bulunamadı) bakiyeden düşülmedi; `admin_adjustment` hareketiyle kayda geçirildi (027). Gerekçe: para hareket ettirmeyen, geri alınabilir (hareketi silmek yeter) ve iz bırakan tek seçenek. Gerçek kullanıcı hesabında fark çıkarsa aynı yol **değil**, önce kök neden araştırılır.
- **Satıcı bilgileri tek kaynak:** yasal metinlerdeki ünvan/adres/MERSİS/telefon/e-posta/veri bölgesi `packages/shared/src/company.ts`'ten gelir; çeviri dosyalarında yalnız `{companyName}` vb. yer tutucular var. Eksikken metin köşeli parantezli yer tutucu gösterir ve admin panelinde uyarı çıkar (yayın engellenmez — sözleşme sayfası zaten yayında).
- **Sorun bildirme kuralları `packages/shared`'de** (`disputes.ts`): web route'u, web formu ve mobil form aynı sabitleri kullanır.

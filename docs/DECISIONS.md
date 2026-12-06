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

## Toptan ve ölçek (Kasım 2026 — vizyon kararları, henüz kodlanmadı)
- **Ürün sayfaları 1 adetten başlar; tekli satış sürer.** Toptan, perakendenin üstüne eklenen bir katmandır. *Gerekçe (proje sahibi):* perakende ve toptan alıcıya aynı platformda hizmet.
- **Adet 10.000'e kadar, müşteri özel adet girebilir** (örn. 20, 537, 3380). Kademe sınırları **10 / 100 / 1000 / 10000**.
- **Toptanda ayrı fiyatlandırma; üretici ve site komisyonu azaltılır.** *Gerekçe:* hacim karşılığı daha uygun birim fiyat. Somut oranlar henüz belirlenmedi (`TODO.md` C8).
- **İleride:** tabla başına adet ve yazıcı başına üretim süresi hesapları eklenecek; sistem çok daha büyük ölçeğe hazırlanacak.
- **Slogan yön olarak korunur:** "ihtiyacın olan baskıyı ve adedini seç, 1 veya binlerce yazıcı aynı anda siparişin için çalışsın." *Not (inceleme, Claude önerisi):* toptan akışı çalışana kadar arayüzde vaat olarak kullanılmaması önerildi (`TODO.md` B15); bu bir öneridir, kesin karar değildir.
- **Açık kararlar** (özel adet interpolasyonu, tasarımcı ücreti, kargo/toplama noktası, kazanç zamanlaması, atama modeli, mobil kapsamı, ilk hedef müşteri, komisyon oranları): `TODO.md` Bölüm C. Karar verilince buraya tarihli olarak taşınır.
- **Fazlandırma (1 Kasım 2026, proje sahibi):** toptan işleri Faz 10.1–10.6 olarak sırayla yapılır; her faz tamamlanınca Claude dokümanlarına (`CLAUDE.md`, `docs/`) işlenir (kapanış kuralı: `TODO.md` §1.1). *Not (Claude önerisi):* 10.2'ye başlamadan önce PayTR test ödemesi (A7) ve canlı doğrulama (A2) yapılmalı.
- **Kök dizin yalnız monorepo dosyalarını tutar** (1 Kasım 2026): eski `src/`, `messages/`, yapılandırma kopyaları ve `apps/mobile/CLAUDE/` silindi; tek doküman kaynağı `docs/`.
- **Kademeler arası fiyat: basamaklı** (1 Kasım 2026, proje sahibi). Adet ulaştığı en yüksek kademenin kuralını alır; 10000 kademesi yalnız tam 10.000 adette. *Gerekçe:* anlaşılır; interpolasyon reddedildi. Bedeli: kademe sınırında fiyat sıçraması (örn. 99 → 100 adet).
- **Toptanda tasarımcı model ücreti her basamakta yarıya iner** (1 Kasım 2026, proje sahibi): 10 adet %50, 100 adet %25, 1000 adet %12,5, 10000 adet %6,25. Birim başına uygulanır, adetle çarpılır; tasarımcının mevcut %90 payı indirimli ücret üzerinden. *Gerekçe:* toptan indirimine ek bir değişken.
- **Toptan anahtarı varsayılan KAPALI** (`NEXT_PUBLIC_MAX_ORDER_QUANTITY`, Claude önerisi, 1 Kasım 2026): Faz 10.2'de sipariş tek yazıcıya gider; büyük adetler çok yazıcılı bölme (10.4) hazır olmadan gerçek müşteriye açılmaz.
- **Site komisyonu kademeli düşer** (4 Kasım 2026, proje sahibi): her kademede %1 azalır, en az %3 → 1–9 adet %10, 10 adet %9, 100 adet %8, 1000 adet %7, 10000 adet %6.
- **Kazanç dağıtımı** (4 Kasım 2026, proje sahibi): yazıcı ortağı filament ve kargo maliyetini kendisi öder. Tasarımcı, kendi belirlediği model ücretinin (toptanda kademeli indirimli) **tamamını** alır (eski %90 kuralı kaldırıldı); site yalnız komisyonu alır; **yazıcı = toplam − site komisyonu − tasarımcı payı**. Uygulama: `calcPayouts`.
- **Hâlâ geçici (karar bekliyor, TODO C9):** işçilik ₺50 birim başına; kargo sabit ₺150 (sipariş başına).
- **Mobil Expo SDK 58'e yükseltildi** (1 Kasım 2026): iPhone'daki Expo Go yalnız en son SDK'yı destekliyor; SDK 57 projesi açılamıyordu. Alternatifler (iOS Simulator'da SDK 57 Expo Go, development build) yerine yükseltme seçildi. *Sonuç:* `react`/`react-dom` workspace genelinde 19.3.0'a hizalandı (RN 0.88 `react ^19.3.0` ister; tek React kopyası şart), web de 19.3.0'a geçti.
- **Detay ekranları SDK 58'de `href: null` ile gizlenemez** (2 Kasım 2026): SDK 58'in JS sekmeleri `href: null` ekranını `hidden: true` yapıp odaklanınca ilk sekmeye `router.replace` ediyor (Router kaynağında `useVisibleTabsWithRedirect`). Ürün/sipariş detayı hâlâ `(tabs)` içinde ve alt çubuk görünür; ekranlar `tabBarButton: () => null` + `tabBarItemStyle: { display: "none" }` ile gizleniyor. Alternatif (detayı kök Stack'e taşımak) alt çubuğu detayda kaybettirirdi, seçilmedi.
- **Faz 10.3 varsayımları (Claude önerisi, 4 Kasım 2026 — kalibrasyon/onay bekliyor):** (1) Model ölçüleri mm kabul edilir (STL/OBJ/3MF birim taşımaz). (2) Tabla kapasitesi basit dikdörtgen ızgara + 5 mm boşluk + yalnız Z etrafında döndürme; nesting/destek yok. (3) Süre = filament kütlesi ÷ akış (PLA 14, PETG 12, ABS 12, TPU 6 g/saat) + tur başına 0,25 saat; reçine için süre tahmini yok. (4) Fiziksel kütle ölçeğin küpüyle büyür (süre tahmini bunu kullanır; FİYAT formülü hâlâ doğrusal, TODO C10). (5) Yazıcı profili yalnız onaylı ortak tarafından, sunucu üzerinden yazılır. Tahminler her yerde "kaba/yaklaşık" etiketiyle gösterilir.

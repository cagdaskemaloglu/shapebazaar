# ShapeBazaar Mobile — Claude için Yönergeler

Bu dosya, `apps/mobile/` içinde çalışan herhangi bir Claude (Code) oturumunun
ilk okuması gereken dosyadır. Amacı: web uygulamasıyla tutarlı, tekrar
üretmeyen, mağaza onayına hazır bir mobil uygulama inşa etmek.

## 📍 Güncel durum (Ekim 2026)
Faz 0–3 cihazda test edildi. Faz 4–6 (sepet, ödeme, siparişler/takip), profil, baskı fotoğrafları (vitrin kartı, galeri), hesap silme ve **PayTR'a geçiş** kodlandı; hangilerinin cihazda doğrulandığı ve neyin beklediği için `docs/ROADMAP.md` (üstteki özet tablo) ve `docs/TESTING.md`. Aralık 2026: toplu sipariş (adet + kademeler, sepette adet ve teslim süresi) ve web'in yeni görsel dili eklendi (`components/ui.tsx`: `Eyebrow`, `OptionPill`, `QuantityStepper`, `formatTL`), cihaz testi bekliyor. Sırada: PayTR kurulum/test, mağaza hazırlığı (`docs/FAZ8-STORE-HAZIRLIK.md`). Yeni oturum önce `docs/ROADMAP.md`'yi okumalı.

## Proje bağlamı
ShapeBazaar, Türkiye merkezli bir 3D baskı pazaryeri. Tasarımcılar model
yüklüyor, alıcılar seçip sipariş veriyor, yazıcı ortakları basıp kargoluyor.
Bu mobil app **sadece alıcı akışını** kapsıyor (v1). Detaylar için:
- `../../docs/mobile/ARCHITECTURE.md` — mimari kararlar ve gerekçeleri
- `../../docs/ROADMAP.md` — hangi fazda neyin yapıldığı/yapılacağı
- `../web/` — referans alınacak mevcut web implementasyonu

## Altın kural: Web'i referans al, kopyalama
Bir ekran/akış üzerinde çalışırken önce `apps/web/src/components/` içinde
karşılığını bul ve iş mantığını oradan anla. Ama:
- UI kodu **birebir port edilmez** — RN'in kendi bileşen/layout mantığı kullanılır.
- İş mantığı (fiyat hesabı, validasyon kuralları) **kopyalanmaz**,
  `packages/shared`'dan import edilir.

## ⚠️ Bu projede zor yoldan öğrenilenler (tekrar keşfetme)

### 1. Native 3D viewer — paket sürümleri kırılgan
- `three` sürümü **`0.162.0`'a sabitli kalmalı** (üstüne çıkma). r163+
  `WebGLRenderer`'dan WebGL1 desteğini kaldırdı, `expo-gl`'in verdiği context
  ise (şu anki `expo-three@8.0.0` ile) WebGL1 varsayıyor. `npm ls three`
  "invalid" peer uyarısı verecek (`expo-three` `^0.166.0` istiyor) — bu
  **beklenen ve zararsız**, göz ardı edin.
- `nativewind` **tam `4.1.23`'e sabitli kalmalı** (caret `^` kullanmayın).
  `4.2.x` sürümleri `react-native-worklets/plugin` bulunamadı hatasıyla
  bundling'i tamamen durduruyor.
- `app.json`'da `icon`/`splash`/`adaptiveIcon` alanları YOK — gerçek görsel
  dosyaları eklenene kadar (Faz 8) böyle kalmalı, yoksa bundling asset
  hatasıyla çöküyor.

### 2. Three.js loader'ları `.load()` değil `.parse()` ile kullanılmalı
`STLLoader`/`OBJLoader`'ın `.load(url, ...)` metodu, tarayıcıya özgü
`FileLoader`/`XMLHttpRequest`/`ProgressEvent` altyapısını kullanıyor — RN'de
bunlar yok, "ProgressEvent doesn't exist" hatası verir. Doğru desen: dosyayı
RN'in kendi `fetch()`'i ile indirip (`arrayBuffer()` veya `text()`), loader'ın
`.parse(data)` metoduna vermek. `ModelViewer3D.tsx`'teki `loadModelFile()`
fonksiyonu bu deseni uyguluyor, yeni bir loader eklerken aynı yaklaşımı takip
edin.

### 3. 3MF formatı desteklenmiyor (bilinçli karar)
`ThreeMFLoader`, three.js'in tarayıcıya özgü DOM/XML API'lerine (muhtemelen
`querySelector`) dayanıyor. İki farklı düzeltme denendi (DOMParser polyfill
dahil), ikisi de "Cannot read property 'mesh' of undefined" hatasını
çözemedi. **Bu formatı mobile'da desteklemeye çalışmayın** — `ModelViewer3D`
zaten 3mf dosyalarını yüklemeden "desteklenmiyor" mesajı gösteriyor. Eğer
ileride tekrar denenecekse: three.js'in kullandığı DOM API'lerini tam
destekleyen ağır bir XML/DOM kütüphanesi (`@xmldom/xmldom` yetersiz kaldı)
veya 3MF'in XML içeriğini elle (regex/manuel string parsing ile,
DOMParser'a hiç dokunmadan) ayrıştıran özel bir mini-parser gerekebilir —
ciddi bir efor, düşük öncelik.

### 4. PanResponder + ScrollView çakışması
Bir jest alanı (3D viewer gibi) bir `ScrollView` içindeyse:
- PanResponder'da **capture-fazı** handler'ları (`onStartShouldSetPanResponderCapture`,
  `onMoveShouldSetPanResponderCapture`) ve `onPanResponderTerminationRequest: () => false`
  şart, ama tek başına iOS'ta yeterli olmayabiliyor.
- En güvenilir çözüm: `onTouchStart`/`onTouchEnd` ile üst ekrana bir
  "kullanıcı şu an viewer'a dokunuyor" sinyali gönderip, o sırada
  `ScrollView`'ı `scrollEnabled={false}` ile **native seviyede** kapatmak.
  `ModelViewer3D`'nin `onInteractionChange` prop'u bunun için var.
- PanResponder'da `gesture.dx`/`gesture.dy` **jestin başından beri kümülatif**
  değerlerdir, frame-başı delta değil — her `onPanResponderMove`'da doğrudan
  toplamaya eklemeyin, bir önceki değerden farkını (delta) alın
  (`onPanResponderGrant`'te sıfırlayıp izleyin).

### 5. Model dosyası: herkese açık adres YOK, imzalı adres var
`models.file_url` tam URL değil, storage path'tir ve `model-files` bucket'ı **özeldir** (018).
Görüntüleyiciye dosyayı vermek için `fetchModelViewUrl(id, { baseUrl: WEB_BASE_URL, accessToken })`
(`@shapebazaar/shared`) ile sunucudan 10 dakikalık imzalı adres alın (`GET /api/models/view-url`).
`getPublicUrl` / eski `getModelPublicUrl` kullanmayın — private bucket'ta 404 verir. Örnek: `app/(tabs)/models/[id].tsx`
(adres gelene kadar görüntüleyici yerine yükleniyor kutusu).

## Stil ve bileşen kuralları
- NativeWind kullan (Tailwind sınıfları), web'deki renk token'larıyla birebir
  aynı hex değerleri — `tailwind.config.js`'de tema olarak tanımlı.
- Component dosya adlandırması web ile aynı desende: `PascalCase.tsx`.

## i18n kuralları
- Çeviri anahtarları **web'deki `messages/en.json`/`tr.json` ile aynı isim ve
  yapıda** olmalı. Sadece alıcı akışında kullanılan namespace'leri taşı.
- next-intl'in `t.rich()` kalıpları i18next'te `Trans` component'i + `{{degisken}}`
  (çift süslü parantez) interpolasyon sözdizimiyle karşılanıyor.

## Asla yapılmaması gerekenler
- **Fiyat hesaplama mantığını mobile'da yeniden yazma.** `packages/shared`'dan import et.
- **İyzico'yu native bir SDK ile entegre etmeye çalışma.** Ödeme, mevcut
  `/api/payment/*` route'ları + WebView üzerinden yürütülüyor (bkz.
  ARCHITECTURE.md). Route'lar Bearer token (`createRequestClient`) destekliyor.
- **Yeni bir Supabase projesi/tablosu oluşturma.** Aynı backend, aynı şema.
- **RLS politikalarını mobile tarafında "bypass etmek" için service-role key kullanma.**
- **`three` veya `nativewind` sürümünü yukarı çekme** (bkz. yukarıdaki "zor
  yoldan öğrenilenler") — özellikle `npx expo install --fix` bu sürümleri
  "düzeltmeye" çalışabilir, çalıştırdıktan sonra `package.json`'da bu iki
  paketin sürümünü tekrar kontrol edin.

## Bir özellik eklerken izlenecek sıra
1. `ROADMAP.md`'de hangi fazda olduğunu kontrol et, sırayı atlama.
2. Web'deki karşılığını oku.
3. Paylaşılması gereken bir iş mantığı varsa, önce `packages/shared`'a taşı/ekle.
4. Mobile ekranını/bileşenini yaz.
5. TR ve EN'de test et.

## Sonradan eklenen kurallar (Faz 4–9) — ihlal etme
- **Ödeme:** PayTR ödeme adresi WebView'e **ana belge** olarak yüklenir (iframe/`html` değil). Sonuç sayfası yakalama yalnız kendi host'umuzda geçerli. Kesin sonuç sunucu bildirimidir; mobil sonuca güvenmez. Detay: `docs/mobile/ARCHITECTURE.md` §4.
- **`Animated` kullanma** (bu kurulumda animasyon kareleri ekrana yansımıyor / görüntü geride kalıyor). `ModelCard` örneğini izle: state + `requestAnimationFrame`. Yeni animasyonu önce cihazda dene.
- **`profiles` üzerinde `.select("*")` / `.select()` yok.** `useProfile`'daki gibi açık kolon listesi. Telefon/bakiye istemciden okunamaz.
- **Hassas yazma yok:** sipariş, ödeme, çekim, fotoğraf onayı yalnız sunucu API'siyle. Kimlikli API için `lib/api.ts` (`apiPost`, `apiGet`, multipart için `apiPostForm` — Content-Type verme).
- **Fotoğraf seçimi:** `expo-image-picker` (SDK 58 sürümü `~58.0.10`, `app.json` eklentisinde galeri izni metni). `expo install` api.expo.dev'e erişemezse sürümü `node_modules/expo/bundledNativeModules.json`'dan alıp `npm install <paket>@<sürüm> -w apps/mobile`. Örnek: `components/DisputeSection.tsx` (sipariş detayında Sorun bildir).
- **Gizli sekmeler:** `(tabs)` altındaki detay ekranları `HIDDEN_TAB_OPTIONS` (`tabBarButton: () => null` + `display: "none"`). **`href: null` KULLANMA:** SDK 58'de gizli sekme odaktayken ana sayfaya geri atıyor; yeni detay ekranı eklerken aynı kalıp (`key={id}` sarmalayıcı + odakta unmount).
- **Modal/galeri:** "açık mı" ile "hangi öğe" ayrı state; kaydırma/olay işleyicileri `visible`'ı asla açmasın.
- **i18n:** her metin TR+EN; anahtarlar eşit. Dil değişimi `setAppLanguage` ile (kalıcı).
- **Hesap silme zorunlu (Apple 5.1.1(v))** — profilden erişilir; kuralları sunucuda (`docs/DECISIONS.md`).
- **Telefon:** sepetteki telefon sunucuda E.164'e normalize edilir (`normalizeTrPhone`); istemci ham girdiyi gönderebilir.
- **Fiyat:** istemci toplamı sunucuyla `≥ ₺1` farklıysa `409 PRICE_CHANGED` (kullanıcıya "sepeti yenile" mesajı). Ağırlığı olmayan model 50 g.
- **Doğrulama:** `npx tsc --noEmit -p tsconfig.json` (temiz olmalı; `*.css` bildirimi `nativewind-env.d.ts`'te) + `npx expo export --platform ios` (paket derleniyor mu).
- **React sürümü tek olmalı:** RN kökte kurulu ve kökteki `react`'i görür. Web ve mobil `react` sürümleri **aynı** tutulur (şu an 19.3.0); farklı olursa mobil "Incompatible React versions" ile açılmaz.

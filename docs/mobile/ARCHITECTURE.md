# ShapeBazaar Mobile — Mimari Kararlar

> Bu doküman, ShapeBazaar'ın React Native/Expo mobil uygulamasına geçişi için
> alınan mimari kararları ve gerekçelerini kayıt altına alır.
>
> **Durum (Ekim 2026):** Faz 0–6 ve profil/fotoğraf/hesap silme özellikleri kodlandı; ödeme **PayTR**'a taşındı (Faz 9). Hangilerinin cihazda
> test edildiği ve neyin beklediği: `docs/ROADMAP.md` ve `docs/TESTING.md`. Sistem geneli: `docs/ARCHITECTURE.md`.

---

## 1. Teknoloji Yığını

| Katman | Seçim | Gerekçe / Not |
|---|---|---|
| Framework | React Native + Expo (SDK 58; Aralık 2026'da 57'den yükseltildi) | — |
| Backend | Aynı Supabase projesi | Web ile birebir aynı DB, RLS, Storage. |
| Sunucu tarafı işlemler | Mevcut Next.js API route'ları (`apps/web/src/app/api/*`) | Mobil, `createRequestClient()` ile hem Bearer token (mobile) hem cookie (web) destekleyen route'ları çağırır — bkz. Bölüm 4. |
| State yönetimi | Zustand (`packages/shared/src/cart/`) | `createCartStore(storage?)` — web `localStorage`, mobile `AsyncStorage`. |
| Stil | NativeWind (`4.1.23` — **caret kullanmayın**, `4.2.x` bozuk) | Web'deki Tailwind alışkanlığını korur. |
| 3D Viewer | `expo-gl` + `expo-three` (saf Three.js, react-three-fiber DEĞİL) | Bkz. Bölüm 2 — bu karar birkaç kez revize edildi. |
| Navigasyon | Expo Router | Next.js App Router'a kavramsal olarak yakın. |
| i18n | i18next + react-i18next + expo-localization | `nav`/`auth` namespace'leri web'den taşındı. |
| Ödeme (mobil) | `react-native-webview` | Bkz. Bölüm 4 — PayTR ödeme adresi WebView'e **ana belge** olarak yüklenir. |

---

## 2. 3D Viewer — Kararın Evrimi (önemli, tekrar keşfetmeyin)

**İlk plan:** `react-three-fiber`. **Terk edildi:** Expo SDK 57 ile r3f'in
`expo-gl` peer sürüm bağımlılığı arasında bilinen bir uyumsuzluk (gerçek
cihazda çökme riski) bulundu.

**İkinci plan (uygulanan):** `expo-gl` + `expo-three`, web'deki
`ModelViewer.tsx` ile aynı yaklaşım (saf Three.js sahne yönetimi, GLView
üzerinde). Bu yolda karşılaşılan ve çözülen sorunlar:

1. **`THREE.WebGLRenderer: WebGL 1 is not supported since r163`** — three.js
   r163'ten itibaren WebGL1 desteğini kaldırdı, ama `expo-gl`'in verdiği
   context (mevcut `expo-three@8.0.0` ile birlikte kullanıldığında) WebGL1
   varsayıyor. **Çözüm:** `three` sürümünü `0.162.0`'a sabitledik. `npm ls`
   bir "invalid peer" uyarısı verecek (expo-three `^0.166.0` istiyor) — bu
   zararsız, three.js'in WebGL1 kaldırma sınırı (r163) expo-three'nin beyan
   ettiği peer aralığından daha kritik.

2. **`ProgressEvent doesn't exist` / `Cannot convert null value to object`** —
   `loader.load(url, ...)` metodu tarayıcıya özgü `FileLoader`/`XMLHttpRequest`
   altyapısını kullanıyor, RN'de yok. **Çözüm:** dosyayı RN'in `fetch()`'i ile
   indirip loader'ın `.parse(data)` metoduna vermek (`.load()` hiç
   kullanılmıyor).

3. **3MF formatı: "Cannot read property 'mesh' of undefined"** —
   `ThreeMFLoader`'ın kendisi three.js'in tarayıcıya özgü DOM/XML API'lerine
   dayanıyor. Bir DOMParser polyfill'i (`@xmldom/xmldom`) denendi, muhtemelen
   `querySelector` desteklemediği için başarısız oldu. **Karar: 3MF formatı
   mobile v1'den bilinçli olarak kapsam dışı bırakıldı.** STL ve OBJ test
   edildi ve çalışıyor; 3MF modelleri mobile'da "desteklenmiyor, web'de
   görüntüleyin" mesajı gösteriyor, web'de sorunsuz çalışmaya devam ediyor.

4. **Rotasyon jesti aşırı hassastı** (küçük dokunuşta model birkaç tur
   dönüyordu) — `PanResponder`'ın `gesture.dx`/`gesture.dy` değerleri jestin
   BAŞINDAN BERİ kümülatiftir, her `onPanResponderMove` çağrısında bunu
   doğrudan rotasyona eklemek üstel bir birikime yol açıyordu. **Çözüm:** bir
   önceki değerden farkı (delta) alıp eklemek.

5. **ScrollView, viewer'ın dokunma jestini çalıyordu** (sayfa kayıyordu) —
   capture-fazı `PanResponder` handler'ları tek başına yeterli olmadı.
   **Çözüm:** `ModelViewer3D`'ye bir `onInteractionChange(active: boolean)`
   prop'u eklendi; üst ekran, kullanıcı viewer'a dokunduğu sürece kendi
   `ScrollView`'ını `scrollEnabled={false}` ile native seviyede kapatıyor.

---

## 3. Repo Yapısı (Monorepo)

```
shapebazaar/
├── apps/
│   ├── web/          ← Next.js (Vercel Root Directory: apps/web)
│   └── mobile/        ← Expo Router
├── packages/
│   └── shared/
│       ├── src/pricing/       ← calcPrintCost, calcTotalPrice
│       ├── src/types/          ← Model, Order (CartItem BURADA DEĞİL, cart/'ta)
│       ├── src/constants/       ← CATEGORIES, MATERIALS, COLORS, SCALES, INFILLS
│       ├── src/queries/models.ts ← fetchModels, fetchModel, canRateModel, fetchRatings, submitRating
│       ├── src/storage/          ← getModelPublicUrl, getModelSignedUrl
│       └── src/cart/              ← createCartStore (CartItem tipi burada, tek kaynak)
├── supabase/           ← değişmez, kökte
└── .github/workflows/    ← değişmez, kökte
```

**Dikkat:** `CartItem` tipi SADECE `cart/index.ts`'te tanımlı olmalı. Daha
önce `types/index.ts`'te de bir kopyası vardı, `index.ts`'in "ambiguous
export" hatası vermesine yol açmıştı — silindi.

---

## 4. Ödeme Stratejisi — PayTR (iyzico'dan geçildi)

Ödeme sağlayıcısı **PayTR iFrame API**. Mobilde kart bilgisi uygulamaya hiç girmez; PayTR'ın güvenli sayfası WebView'de açılır.

1. `app/checkout.tsx`, `POST {WEB}/api/payment/init`'e sepeti (+ `locale`) `Authorization: Bearer <access_token>` ile gönderir (`401`'de oturumu yenileyip bir kez daha dener; `PRICE_CHANGED` için ayrı mesaj).
2. Sunucu fiyatı yeniden hesaplar, siparişi kaydeder ve `{ paymentUrl, orderId }` döner (`paymentUrl` = `https://www.paytr.com/odeme/guvenli/<token>`).
3. WebView **`source={{ uri: paymentUrl }}`** ile **ana belge** olarak yükler. *iframe veya `html` kullanılmaz:* alt çerçeve gezintileri `onShouldStartLoadWithRequest`'e düşmez; ödeme sonrası PayTR kullanıcıyı bizim `/payment/success|failed` sayfamıza ana çerçevede yönlendirir ve biz bu gezintiyi yakalarız.
4. Sonuç URL'si yalnız **kendi host'umuzda** (`www.shapebazaar.com` / `EXPO_PUBLIC_WEB_URL` host'u) eşleşirse sonuç sayılır; başarıda sepet temizlenir ve native `payment/success` (sipariş no), başarısızda `payment/failed` (sepet korunur) açılır. Yakalama tek seferliktir (`finished` ref), çıkış onayı + Android geri tuşu vardır.
5. **Kesin sonuç sunucuya PayTR bildirimiyle gelir** (`/api/payment/callback`); başarı ekranı sadece arayüzdür. Bildirim birkaç saniye gecikebilir → Siparişler sekmesi her odakta yenilenir, listelenen siparişler yalnızca `paid_at` dolu olanlardır.
6. Hata ekranı sunucu/token/ağ ayrımını kodla gösterir (`NO_SESSION`, `HTTP_401_TOKEN/SERVER`, `PRICE_CHANGED`, `HTTP_xxx`, `NETWORK`).

## 5. Neler Web'de Kalıyor (v1 kapsamı DIŞINDA)
- Tasarımcı model yükleme/düzenleme, Partner paneli, Admin paneli
- 3MF format desteği (mobile — bkz. Bölüm 2)
- "Nasıl Çalışır" / Misyon-Vizyon gibi içerik sayfaları

## 6. Sonradan eklenen mimari kararlar (Faz 4–9)
- **Gezinme:** 5 sekme (Ana sayfa, Ara, Sepet, Siparişler, Profil). Ürün (`models/[id]`) ve sipariş (`order/[id]`) detayı **`(tabs)` içinde gizli sekme** (`tabBarButton: () => null` + `display: "none"`; SDK 58'de `href: null` odaktaki ekranı ana sayfaya attığı için bırakıldı), `backBehavior="history"`; alt çubuk görünür kalır. Detay ekranları `key={id}` ile sarılır ve odak kaybedilince unmount olur (3D viewer GL bağlamı arkada yaşamasın).
- **Kimlikli API çağrıları:** `lib/api.ts` → `apiPost` (Bearer, `401`'de oturum yenileme, `ApiError.data` ile sunucu yanıtı). Teslim onayı, hesap silme bunu kullanır; ödeme ekranı kendi akışına sahiptir.
- **Veri erişimi:** tüm okumalar `@shapebazaar/shared` sorgularıyla; `profiles`'ta **açık kolon listesi** (`useProfile`), `select("*")` yok. Hassas yazma yok (sipariş, ödeme, çekim yalnız sunucu).
- **Ürün kartı (`ModelCard`):** 4:3 çerçeve, `contain`; vitrin fotoğrafı varsa sol üstte mini buton → görsel çevrilir, buton "3D"ye döner; fiyat satırında kargo hariç baskı ücreti. **`Animated` kullanılmaz**: görüntü `face`/`scaleX` state'inden çizilir, çevirme `requestAnimationFrame` ile state günceller (Animated'da görüntü bir basış geride kalıyordu).
- **3D viewer (`ModelViewer3D`):** dünya eksenli (trackball) döndürme + eylemsizlik, hassasiyet görünüm genişliğine oranlı, oransal pinch zoom, başlangıç yönelimi `rotation` x/y/**z** (radyan, web ile aynı), `colorHex` değişince model rengi anında güncellenir, dolgu ışığı. 3MF yok.
- **Fotoğraf galerisi (`PrintPhotoStrip`):** `visible` ile `index` **ayrı** state; kaydırma olayı yalnız `index`'i günceller (eskiden kapanırken yeniden açılıyordu).
- **Dil:** i18next; cihaz dili + Profil'den kalıcı seçim (`setAppLanguage`, AsyncStorage).
- **Profil:** `app/(tabs)/profile.tsx` (menü, dil, yasal bağlantılar — web sayfaları `WebBrowser` ile, hesap silme, çıkış), `app/account/edit.tsx` (ad, kullanıcı adı, şehir, hakkında), `app/account/delete.tsx` (web ile aynı API: önce `dryRun` ile engeller/etki, sonra yazıyla onay). Tasarımcı/yazıcı/admin için "Web panelini aç" kartı.
- **Google OAuth (Expo Go):** `redirectTo` host'u IP ise Supabase allow-list'e bakmadan reddeder → `AuthProvider` dev'de host'u `127.0.0.1`'e çevirir; geliştirmede hata metni `redirectTo`'yu gösterir.
- **Mağaza:** `eas.json` (`preview`, `production`), `usesNonExemptEncryption: false`; ikon/splash görselleri henüz yok (`docs/FAZ8-STORE-HAZIRLIK.md`).

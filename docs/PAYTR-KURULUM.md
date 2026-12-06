# PayTR entegrasyonu — kurulum, yama ve canlıya alma

> iyzico canlı başvurusu reddedildi; ödeme altyapısı **PayTR iFrame API**'ye geçirildi (resmi doküman: dev.paytr.com/iframe-api).
> Kod tarafı hazır ve test edildi; bu dosya **senin yapacağın** adımları içerir.

## 1. Akış (özet)
1. İstemci `POST /api/payment/init` çağırır (fiyat yine sunucuda yeniden hesaplanır).
2. Sunucu siparişi `pending` yazar (`merchant_oid` = sipariş UUID'si, **tiresiz**), PayTR'dan **token** alır, `paymentUrl` döner.
3. **Web:** tarayıcıyı `paymentUrl`'e yönlendirir (tam sayfa). **Mobil:** WebView `paymentUrl`'i ana belge olarak yükler.
4. Ödeme sonrası PayTR kullanıcıyı `…/payment/success?orderId=…` veya `…/payment/failed?orderId=…` sayfasına yönlendirir. **Bu sayfalar sadece arayüzdür, sonuç için güvenilmez.**
5. **Ödemenin kesin sonucu**, PayTR'ın sunucuya gönderdiği bildirimdir: `POST /api/payment/callback` (hash ile doğrulanır; sipariş `paid` olur, yazıcı işi açılır, e-posta gider; düz metin `OK` döner).

## 2. Yapman gerekenler

### 2.1 PayTR Mağaza Paneli
- **Bildirim URL'si:** Destek & Kurulum › Ayarlar › Bildirim URL Ayarları → `https://www.shapebazaar.com/api/payment/callback`
  (PayTR'da **tek** bildirim URL'si olur; web ve mobil aynı adresi kullanır.)
- Panelden **Mağaza No (merchant_id)**, **Mağaza Parolası (merchant_key)** ve **Mağaza Gizli Anahtarı (merchant_salt)** değerlerini al.

### 2.2 Vercel ortam değişkenleri (apps/web)
| Değişken | Değer |
|---|---|
| `PAYTR_MERCHANT_ID` | panelden |
| `PAYTR_MERCHANT_KEY` | panelden (gizli) |
| `PAYTR_MERCHANT_SALT` | panelden (gizli) |
| `PAYTR_TEST_MODE` | `1` = test, `0` = canlı. **Açıkça `0` veya `1` olmalı**; yoksa ödeme `503 PAYMENT_NOT_CONFIGURED` verir (yanlışlıkla test/canlı karışmasın) |
| `NEXT_PUBLIC_SITE_URL` | `https://www.shapebazaar.com` |

`IYZICO_*` değişkenleri artık kullanılmıyor → silinebilir.
`.env.local.example` dosyasına şu satırları ekle (iyzico satırlarını kaldır):
```
PAYTR_MERCHANT_ID=
PAYTR_MERCHANT_KEY=
PAYTR_MERCHANT_SALT=
PAYTR_TEST_MODE=1
```

### 2.3 `CartDrawer.tsx` yaması (✅ 1 Kasım 2026'da zip kopyasında uygulandı; kendi repon farklıysa elle yap)
Dosya: `apps/web/src/components/cart/CartDrawer.tsx`, `handlePayment` içinde.

**(a)** `fetch("/api/payment/init", …)` çağrısının JSON gövdesine `locale` ekle (`address,` satırının altına):
```ts
          address,
          locale: window.location.pathname.split("/")[1] === "en" ? "en" : "tr",
```
**(b)** `const res = await fetch(...)` satırından sonra, `} catch (err) {` satırına kadar olan bloğu (iyzico `checkoutFormContent`'i sayfaya enjekte eden tüm kod: script yeniden oluşturma, kapsayıcı ref, vb.) **şununla değiştir**:
```ts
      const data = await res.json().catch(() => ({}));

      if (!res.ok || data.error) {
        setPayError(data.error ?? t("errors.connection"));
        setPaying(false);
        return;
      }
      if (!data.paymentUrl) {
        setPayError("Ödeme sayfası alınamadı. Lütfen tekrar deneyin.");
        setPaying(false);
        return;
      }

      // PayTR güvenli ödeme sayfasına tam sayfa yönlendirme. Sonuç, PayTR'ın sunucuya gönderdiği bildirimle
      // (/api/payment/callback) kaydedilir; yönlendirme sürerken "ödeme başlatılıyor" durumu açık kalır.
      window.location.href = data.paymentUrl;
```
(`setPayError` / `setPaying` adları dosyanda farklıysa mevcut karşılıklarını kullan. iyzico formu için tutulan state/ref'ler ve `useEffect`'ler artık gereksiz → silinebilir; derleme uyarısı verirse kaldır.)

### 2.4 Eski iyzico kodunu temizle (✅ 1 Kasım 2026: `lib/iyzico.ts` silindi, `iyzipay` kaldırıldı)
- `apps/web/src/lib/iyzico.ts` dosyasını sil. Önce `grep -rn "lib/iyzico" apps/web/src` ile başka kullanım kalmadığını doğrula (callback ve init artık kullanmıyor).
- `package.json`'da `iyzipay` bağımlılığı varsa kaldır (`npm uninstall iyzipay`).

### 2.5 Deploy sırası
1. Vercel'de ortam değişkenlerini gir, **PayTR panelinde bildirim URL'sini kaydet**.
2. Zip'i uygula, `CartDrawer` yamasını yap, commit/push → Vercel deploy.
3. `PAYTR_TEST_MODE=1` ile **test ödemesi** yap (aşağıdaki liste).
4. PayTR canlıya alma onayı gelince `PAYTR_TEST_MODE=0` yap ve yeniden deploy et.

## 3. Test listesi (test modunda)
- [ ] Web: sepet → ödeme → PayTR sayfası açılıyor mu → test kartıyla başarılı ödeme → başarı sayfası; **birkaç saniye içinde** sipariş `paid`, yazıcı havuzunda iş, onay e-postası
- [ ] Web: PayTR sayfasında ödemeyi iptal et / başarısız kartla dene → başarısız sayfası; sipariş `cancelled` (payment_failed)
- [ ] Mobil: aynı iki senaryo; WebView başarı/başarısız sayfasında kendiliğinden kapanıp native ekrana geçiyor mu
- [ ] Mobil: **ödeme sonrası Siparişler sekmesinde sipariş görünüyor mu** (bildirim birkaç saniye gecikebilir; sekmeye dönünce yenilenir)
- [ ] Aynı sipariş için PayTR'ın bildirimi tekrar gelirse (panelden "bildirimi yeniden gönder" varsa) ikinci e-posta/iş **oluşmuyor** mu
- [ ] Vercel loglarında `[paytr callback] … → MARK_PAID` satırı; hata varsa `HASH DOĞRULANAMADI` olmamalı (olursa key/salt yanlış)
- [ ] Admin › **İadeler** sekmesi: tasarımcı hesabı silme senaryosunda iptal edilen sipariş burada görünüyor, "İade et" PayTR'da iadeyi yapıyor

## 4. Bilinmesi gerekenler
- **Taksit yok** (`no_installment=1`): tahsil edilen tutar sipariş tutarına eşit. Taksit açılırsa PayTR vade farkıyla daha yüksek tutar bildirir (kod `≥` kontrol eder) ve komisyon/vade farkı hesabı ayrıca düşünülmeli.
- **Para akışı hâlâ platformda toplanıyor** (cüzdan/çekim sistemi). PayTR'ın pazaryeri/alt üye iş yeri (split ödeme) seçeneği ve mevzuat uyumu sağlayıcıyla ve muhasebeciyle netleştirilmeli.
- `merchant_oid` yalnızca alfanümerik olabilir (en fazla 64) → UUID tiresiz kullanılır; bildirimde `oidToOrderId` geri çevirir.
- Bildirim hash'i geçemezse işlenmez (`400`); geçici hatada `500` döner, PayTR yeniden dener. Yanıt yalnızca işlendiğinde düz metin `OK`.
- İade: PayTR iade API'si çalışır (`POST /odeme/iade`); kısmi iade desteklenir. **Canlıda ilk iadeyi küçük bir tutarla dene.**
- Mağaza incelemesi (Apple/Google): inceleme notunda PayTR test ödemesinin nasıl yapılacağı açıklanmalı (bkz. FAZ8-STORE-HAZIRLIK.md).

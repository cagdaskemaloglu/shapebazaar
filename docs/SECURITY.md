# Güvenlik

> Güncel: Ekim 2026. Yeni özellik yazmadan önce §4 kontrol listesini oku.

## 1. Tehdit modeli (neden bu kadar katı?)
- **Anon anahtarı herkesin elinde** (sitenin JS'inde ve mobil pakette). Giriş yapmış herhangi bir kullanıcı, kendi JWT'siyle Supabase REST API'sine **doğrudan** istek atıp politikalarının izin verdiği her şeyi yapabilir; arayüzün ve API route'larının kısıtları onu bağlamaz.
- Bu yüzden her tablo için sorulacak soru: *"Bir kullanıcı bunu API'yi atlayıp doğrudan yazarsa/okursa ne olur?"*
- Para (cüzdan, çekim, kazanç, iade) ve rol/yetki alanları **saldırı hedefidir**.

## 2. Uyguladığımız kalıplar
1. **Hassas yazmalar yalnızca service-role** (Next.js API). Kullanıcı rollerinin bu tablolarda INSERT/UPDATE/DELETE yetkisi yok.
2. **Sunucuda yeniden hesaplama:** sepet tutarı `priceCart` ile (DB'deki fiyat/ağırlık); istemci toplamı sadece karşılaştırılır (`409 PRICE_CHANGED`).
3. **Korunan kolonlar tetikleyiciyle** (rol, bakiye, partner onayı, yayın durumu, sayaçlar, vitrin, sahiplik, puan taşıma). `current_user` ile kullanıcı isteğini ayırır; `jsonb_populate_record` ile kolon adına bağımlı olmadan geri yazar.
4. **Kolon düzeyi yetki:** `profiles` (telefon, bakiye kapalı), `print_jobs` (yalnız üstlenme kolonları).
5. **SECURITY DEFINER fonksiyonlar kilitli** (`REVOKE … FROM PUBLIC, anon, authenticated`).
6. **Ödeme bildirimi hash ile doğrulanır** (sabit zamanlı karşılaştırma), idempotent; başarı sayfaları güvenilmez sayılır.
7. **Eksik/uyumsuz tutar siparişi "ödendi" yapmaz** (iade bekliyor).
8. **Dosya yüklemeleri sunucuda doğrulanır** (JPEG sihirli bayt, boyut, sahiplik, sayı sınırı). Tarayıcı yeniden kodlama ile EXIF'i atar (sunucu ek olarak temizlemez — yazıcılar güvenilen/onaylı kullanıcılar).
9. **Çift işlem koruması:** durum geçişleri koşullu UPDATE/`FOR UPDATE` ile (çekim, iade, bildirim, hesap silme).

## 3. Denetim geçmişi (bulgu → düzeltme)
| Bulgu | Etki | Düzeltme |
|---|---|---|
| `orders_own_update/insert` kolon kısıtsız | alıcı kendi siparişinin `status`/`total_amount`'unu yazabilirdi | 007 |
| `increment_wallet` herkese açık | anon anahtarla sınırsız bakiye | 010 |
| `profiles_self_update` kolon kısıtsız | kullanıcı kendini `admin` yapabilir, bakiye/partner onayı yazabilirdi | 010 (tetikleyici) |
| models insert/update kısıtsız | admin onayı olmadan yayınlama, sayaç/sahiplik değiştirme | 010 |
| ratings güncellemede `model_id` değişebiliyordu | satın alma şartını atlayarak puan | 010 |
| Çekim: tarayıcıdan doğrudan insert, bakiye düşmüyordu | aynı bakiyeyle sınırsız talep | 010 (`request_withdrawal`) |
| `order_items` "System inserts" politikası | alıcı ödenmiş siparişine sahte `model_price` ekleyip tasarımcı kazancı yazdırabilirdi | 011 |
| `print_jobs` herkese açık INSERT | havuza sahte iş / kendini yazıcı atama | 011 |
| Eski `Partners can …` politikaları | sıkı politikalarla OR'lanıp kısıtı gevşetiyordu | 011 |
| Tasarımcı aktif siparişli modeli silebiliyordu | yazıcı dosyayı alamaz, kazanç kaybolur | 011 |
| `profiles_public_read` + tablo SELECT | **herkesin telefonu ve bakiyesi** okunabiliyordu (KVKK) | 012 |
| Fiyat istemciden geliyordu | sahte düşük tutar, sahte `designPrice` | `priceCart` |
| **Reçine PLA fiyatıyla satılıyordu** | eksik tahsilat | `printPricing` (tablo anahtarı) |
| Çerez politikası Google Analytics/Stripe'tan söz ediyordu (kodda yok) | yanlış beyan | çerez metni düzeltildi |
| `reset-print-jobs` cron'u kimliksiz istemciyle çalışıyordu | güncellemeler RLS'e takılıp sessizce hiçbir şey yapmıyordu | admin client |

## 4. Yeni özellik kontrol listesi
- [ ] Yeni tablo: RLS açık mı? Kullanıcıdan yazma yetkisi alındı mı? Hassas yazma service-role'de mi?
- [ ] Yeni kolon (özellikle rol/para/durum/sayaç): kullanıcı doğrudan güncelleyebilir mi? Tetikleyici/kolon yetkisi gerekir mi?
- [ ] Yeni RPC/SECURITY DEFINER: `REVOKE` edildi mi? Parametreyle başkası adına işlem yapılabilir mi?
- [ ] İstemciden gelen tutar/rol/durum/ID sunucuda yeniden doğrulanıyor mu? Sahiplik kontrolü var mı?
- [ ] API route kimliği doğruluyor mu (`createRequestClient`)? Mobil için Bearer çalışıyor mu?
- [ ] Çift çağrı/yarış durumunda güvenli mi (idempotent, koşullu UPDATE)?
- [ ] Hata durumunda yarım kalmış kayıt (hayalet sipariş, kalemsiz sipariş) kalıyor mu?
- [ ] Kişisel veri ekliyorsa gizlilik politikası, hesap silme ve anonimleştirme kapsamı güncellendi mi?
- [ ] Hem **saldırı** (kötü niyetli doğrudan çağrı) hem normal akış test edildi mi?
- [ ] *(Toptan eklenirken)* Adet sunucuda tamsayı ve 1–10000 aralığında zorlanıyor mu (negatif/ondalık/çok büyük/NaN reddi, tutar taşması)? Kademe fiyatı ve komisyon oranı yalnızca sunucuda hesaplanıp kalemde saklanıyor mu?
- [ ] *(Toptan eklenirken)* Parti/alt iş ve yazıcı profili tablolarında RLS açık, kullanıcıdan yazma yok, yazıcı yalnız kendi partisinin izinli kolonlarını güncelleyebiliyor mu? Bir yazıcı başkasının partisini üstlenebilir/kaydedebilir mi?

## 5. Sırlar ve operasyon
- Anahtarlar yalnız Vercel/EAS ortam değişkenlerinde. `.env*` dosyaları repo'ya/zip'e girmez (ilk zip'te `.env` vardı — paylaşırken çıkar).
- `ADMIN_SETUP_KEY` yalnız ilk admini oluşturmak içindir → **sonra sil**.
- `CRON_SECRET` cron çağrılarını korur. PayTR `merchant_key`/`merchant_salt` asla istemciye/loga gitmez.
- Service-role anahtarı sadece sunucuda (`createAdminClient`).

## 6. Kalan / bilinen riskler
- `profiles.role` ve `is_partner_approved` **herkese açık okunur** (kimin admin/partner olduğu görünür); tasarımcı sayfaları ve politikalar buna dayanıyor. Gerekirse ayrılır.
- `models.file_url` içeriği yayın sonrası tasarımcı tarafından değiştirilebilir (içerik değiştirme riski); dosya sürümleme/yeniden onay yok.
- `print-photos` bucket'ı herkese açık: onay bekleyen fotoğrafın adresini bilen önceden görebilir (UUID adlar tahmin edilemez).
- Çekim ödemesi elle (banka); admin onayı kritik. Para tutan **cüzdan sistemi mevzuat/pazaryeri uyumu** için PayTR ve muhasebeciyle netleştirilmeli.
- Kendi API route'larımızda (ödeme başlatma, hesap silme vb.) uygulama düzeyinde oran sınırlama yok; yalnız Supabase Auth'un yerleşik limitleri geçerli (panelde Authentication › Rate Limits).
- Canlıda hâlâ doğrulanacak: `security_audit.sql` tüm satırları `true`; 011 ve 012'nin uygulanması.
- CI migration iş akışı çalışmıyor (secret'lar) → migration'lar elle uygulanıyor.
- **Toptan (planlanan) için yeni riskler:** büyük tutarlı siparişlerde ödeme dolandırıcılığı ve iade/iptal kötüye kullanımı; kademe fiyatını istemciden manipüle etme; yazıcının partiyi üstlenip teslim etmemesi; kalite kontrolü olmadan para ödenmesi; kullanıcı modeli üzerinden yasaklı/telifli içerik basımı. Ayrıntı: `TODO.md` B1–B12.
- **Adet doğrulaması uygulandı (Faz 10.2):** `normalizeQuantity` yalnız tamsayı JSON sayısını (1–10000) kabul eder; metin/ondalık/NaN/Infinity/0/negatif/üst sınır aşımı reddedilir; fiyat ve kademe istemciden alınmaz, `payment/init` tarafında yeniden hesaplanır. DB tarafında CHECK kısıtları (013). Toptan anahtarı kapalıyken (`NEXT_PUBLIC_MAX_ORDER_QUANTITY` yok/1) adet > 1 sunucuda reddedilir.
- **Yazıcı profili (Faz 10.3):** `printer_profiles` RLS açık, istemciye yalnız SELECT (yalnız kendi satırı + admin); yazma yalnız `PUT /api/partner/printer-profile` ile (onaylı yazıcı ortağı, `printer_id` oturumdan, `parsePrinterProfile` doğrulaması + DB CHECK kısıtları). Tahmin sonuçları bilgilendiricidir, fiyat/ödeme/kazanç hesabına GİRMEZ (para kuralları yalnız `bulkPricing.ts` ve `payouts.ts`).

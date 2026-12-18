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
4. **Kolon düzeyi yetki:** `profiles` (telefon, bakiye kapalı). `print_jobs`'a kullanıcı hiç yazamaz (019; üstlenme/baskıya alma sunucu API'si).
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
| Yazıcı kendi `print_jobs` satırında `status`'u istediği değere çekebiliyordu (008 kolon yetkisi) | toplu siparişte kargosuz/fotoğrafsız `done` → kazanç | 015 tetikleyicisi: tarayıcıdan yalnız `available→claimed`, `claimed→printing`; `offered` satır değiştirilemez |
| Yazıcı üstlenirken `deadline`'ı kendisi yazıyordu (008 kolon yetkisi) ve bölge kontrolü yoktu | PostgREST'le süreyi bir yıl sonraya yazıp işi havuza hiç döndürmemek (sipariş rehin); başka bölgenin işini üstlenmek | Aralık 2026: `POST /api/partner/jobs/claim` + `start-printing` (onaylı yazıcı, bölge eşleşmesi, durum koşullu güncelleme, süre sunucuda) + 019 (kullanıcı UPDATE yetkisi/politikası kaldırıldı) + denetim kontrolü |
| **`model-files` bucket'ı canlıda public** (kod `getPublicUrl` kullanıyordu) | yayında olmayanlar dahil **her ücretli/lisanslı orijinal dosya** `…/object/public/model-files/<tasarımcı>/<model>.stl` ile indirilebiliyordu | Aralık 2026 (Faz A): görüntüleyici `api/models/view-url` (10 dk imzalı adres; yayında olmayan yalnız sahibine/admin'e, `canViewModelFile` testli) + 018 (bucket private) + denetim kontrolü |
| İletişim formu girdiyi kaçışsız HTML'e gömüyor ve **formdaki adrese otomatik yanıt** gönderiyordu | bizim alan adımızdan herhangi bir adrese saldırganın yazdığı içerikle e-posta (spam/oltalama), Resend kotası | Faz A: otomatik yanıt kaldırıldı, HTML kaçışı, uzunluk sınırı, bal küpü alanı, IP başına 5 istek/10 dk |
| Teslim onayında kazançlar ayrı ayrı yazılıyordu (durum önce `delivered`) | yarıda kesilirse kazanç kaybı / defter ≠ bakiye, tekrar deneme yolu yok | 016 `payout_order_delivery()` (tek işlem, `payout_key` tekil) |
| Giriş sonrası `?next=` doğrulanmıyordu (`${origin}${next}`) | `?next=@kotu.com` → `https://site@kotu.com` açık yönlendirme (oltalama) | Faz A: `safeNextPath` (shared, testli) — auth callback + giriş formu |
| 3MF tamamen belleğe açılıyordu (`unzipSync`) | küçük bir zip bombası geometri fonksiyonunu bellek tükenmesiyle düşürür | Faz B: `lib/zip3mf.ts` akış hâlinde açar, açılmış bayt 256 MB'ı aşınca durur (başlıktaki boyut yalan olsa da; testli) |
| `admin/setup` sayfası `ADMIN_SETUP_KEY` ile herkesi admin yapabiliyordu | anahtar sızarsa/silinmezse tam yetki | Faz B: sayfa kaldırıldı; admin ataması SQL Editor'da (`UPDATE profiles SET role='admin' WHERE id=…`) |
| Yazıcı havuzu başka yazıcıların üstlendiği işlerde ve tekliflerde alıcının ad/adres/telefonunu döndürüyordu | gereksiz kişisel veri ifşası | Faz B: `partner/jobs/list` yalnız işi üstlenen yazıcıya gönderir; diğerlerinde yalnız il/ilçe |
| E-posta şablonları kullanıcı girdisini (ad, model başlığı, takip no) kaçışsız gömüyordu | e-postada HTML/bağlantı enjeksiyonu (oltalama) | Faz B: `escapeHtml` + konu satırında satır sonu temizliği (testli) |
| Güvenlik başlıkları eksikti (HSTS, CSP, Permissions-Policy) | tıklama hırsızlığı, `<base>` enjeksiyonu, protokol düşürme | Faz B: `next.config.ts` — HSTS, Permissions-Policy, CSP (`frame-ancestors/base-uri/object-src/form-action` uygulanır; kaynak yönergeleri önce report-only, Faz B 2. sprintte **uygulandı**) |
| Cron route'ları `Bearer ${process.env.CRON_SECRET}` ile karşılaştırıyordu | `CRON_SECRET` tanımsızsa `Authorization: Bearer undefined` ile herkes cron'u (iş sıfırlama, PII temizliği) tetikleyebilirdi | Faz B 2: `lib/cronAuth.ts` `isCronRequest` — sır yoksa her istek reddedilir; tüm cron'lar bunu kullanır (testli) |
| `model-files`'a giriş yapmış herkes herhangi bir klasöre yükleyebiliyordu (canlıda elle eklenmiş politika) | başka kullanıcının klasörüne dosya bırakma | 022: politika kaldırıldı, yükleme yalnız `{uid}/…` (SQL testli; denetimde kontrol) |
| Yazıcı `print_jobs`'u tarayıcıdan güncelleyebiliyordu (008 kolon yetkisi) | `deadline` uzatma, bölge dışı iş alma | 021: UPDATE yetkisi kaldırıldı; üstlen/baskıya al sunucu API'si |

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

## 5. Sırlar ve operasyon
- Anahtarlar yalnız Vercel/EAS ortam değişkenlerinde. `.env*` dosyaları repo'ya/zip'e girmez (ilk zip'te `.env` vardı — paylaşırken çıkar).
- `ADMIN_SETUP_KEY` yalnız ilk admini oluşturmak içindir → **sonra sil**.
- `CRON_SECRET` cron çağrılarını korur. PayTR `merchant_key`/`merchant_salt` asla istemciye/loga gitmez.
- Service-role anahtarı sadece sunucuda (`createAdminClient`).

## 6. Kalan / bilinen riskler
- `profiles.role` ve `is_partner_approved` **herkese açık okunur** (kimin admin/partner olduğu görünür); tasarımcı sayfaları ve politikalar buna dayanıyor. Gerekirse ayrılır.
- `models.file_url` içeriği yayın sonrası tasarımcı tarafından değiştirilebilir (içerik değiştirme riski); dosya sürümleme/yeniden onay yok.
- **Görüntüleyici hâlâ orijinal dosyayı indirir** (imzalı, 10 dk). Yayındaki modelin sayfasını açan kişi dosyayı tarayıcı geliştirici araçlarından kaydedebilir. Kalıcı çözüm: sunucuda üretilen düşük çözünürlüklü/filigranlı önizleme (GLB) — `docs/STARTUP-PLANI.md` Faz E. Bugünkü kazanç: kalıcı herkese açık adres yok, yayında olmayan dosyalar kapalı, adresler süreli.
- `print-photos` bucket'ı herkese açık: onay bekleyen fotoğrafın adresini bilen önceden görebilir (UUID adlar tahmin edilemez).
- Çekim ödemesi elle (banka); admin onayı kritik. Para tutan **cüzdan sistemi mevzuat/pazaryeri uyumu** için PayTR ve muhasebeciyle netleştirilmeli.
- Oran sınırlama: yalnız iletişim ve şikâyet formlarında ve **süreç içi** (`lib/rateLimit.ts`; sunucusuz ortamda her örneğin kendi sayacı → en iyi çaba). Ödeme başlatma, hesap silme, teklif vb. için kalıcı/dağıtık sınır (Upstash/Vercel WAF) Faz B'de. Supabase Auth'un yerleşik limitleri geçerli.
- Aralık 2026: canlıda `security_audit.sql` sorgu 1 tümü `true` (011, 012 uygulanmış; 013–015 kontrolleri de `true`). Her migration'dan sonra yeniden çalıştır.
- **18 Aralık 2026:** 016–020 canlıya uygulandı; SORGU 1 → 27/27 `true`, `model-files` bucket'ı artık özel. SORGU 5'te admin test hesabında 71,85 ₺ bakiye/hareket farkı (016 öncesi test siparişleri; gerçek kullanıcı parası değil) → 027 ile açıklamalı `admin_adjustment` olarak deftere işlendi, bakiye değişmedi (canlıda uygulandı; mutabakat tüm hesaplarda 0). SORGU 4 bulgusu: `model_files_auth_upload` politikası giriş yapmış herkesin `model-files`'a **herhangi bir klasöre** yüklemesine izin veriyor (kendi klasörü şartı yok; üzerine yazma/silme yok) → 022 canlıya uygulandı (18 Aralık 2026), politika kaldırıldı.
- **18 Aralık 2026 (ikinci sprint):** 022–026 → kod deploy → 021 canlıda; SORGU 1 → **31/31 `true`**. Canlıda `Authorization: Bearer undefined` ile cron isteği 401 alıyor.
- **CSP uygulanıyor** (18 Aralık 2026): canlıda report-only iken halka açık 25 sayfa + 3D görüntüleyicili model sayfası Playwright ile tarandı → ihlal yok (dedektör bilerek enjekte edilen ihlalle doğrulandı); giriş gerektiren sayfalar tarama dışı kaldı, kaynak kodu dış adres için tarandı ve yükleme önizlemesinin `blob:` fetch'i için `connect-src blob:` eklendi (tarayıcıda doğrulandı). Yeni bir dış kaynak (analitik, CDN, harita) eklerken `next.config.ts` `CSP`'ye ekle. `script-src 'unsafe-inline'` nonce'a geçilene kadar kalır.
- Sorun bildirimi fotoğrafları özel bucket'ta (`dispute-photos`), yalnız service-role; admin 10 dk'lık imzalı adresle görür. Sorun bildirme kullanıcı başına saatte 5 (süreç içi).
- Lisans beyanı tasarımcının **beyanıdır**; platform kaynağı doğrulamıyor. Şikâyet gelince admin karar verir (`takedown_requests`); tekrar ihlal sayısı panelde görünür, otomatik hesap kapatma yok.
- Şikâyet formu herkese açık (giriş yok): IP başına saatte 5 + bal küpü, süreç içi sınır (en iyi çaba).
- Yazıcı üstlenme/baskıya alma sunucuda (021); tarayıcının `print_jobs` yazma yetkisi yok. 021 canlıda (18 Aralık 2026); 008'in kolon yetkisi kaldırıldı.
- CI migration iş akışı çalışmıyor (secret'lar) → migration'lar elle uygulanıyor. **Dikkat:** secret'lar düzeltilirse iş akışı main'e push'ta tüm yeni migration'ları sırayla uygular — 018'in "önce kod" kuralı bozulur (kısa süre). Staging + onay adımı Faz B'de.
- **Uygulama CI'ı (`.github/workflows/ci.yml`)** her push'ta testleri, tip denetimini, `next build`'i, mobil `tsc`'yi ve SQL testlerini çalıştırır; lint hataları engeller (React Compiler önerileri uyarı).

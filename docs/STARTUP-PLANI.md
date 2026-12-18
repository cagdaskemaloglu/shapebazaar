# ShapeBazaar — Yatırım Alabilir Startup Planı

> Aralık 2026 · Beş rollü bir "sanal ekip" (strateji/yatırımcı, web ürün-tasarım, mobil, CTO/platform, büyüme-operasyon-hukuk) repo'yu inceledi ve pazarı araştırdı; bu dosya onların bulgularının birleşimidir.
> Etiketler: **[kod]** geliştirme · **[kurucu]** · **[avukat]** · **[mm]** mali müşavir · **P0/P1/P2** öncelik · **S/M/L** efor.
> Hukuki/vergisel maddeler araştırma niteliğindedir; uygulamadan önce avukat/mali müşavir onayı gerekir. Rakamların kaynakları §7'de; "doğrulanmadı" olanlar öyle işaretli.

## 0. Tek paragrafta durum
Ürün çekirdeği güçlü ve rakiplerde olmayan bir birleşim sunuyor: **lisanslı katalog + yerel yazıcı ağı + tarihli toplu sipariş + fotoğraflı kalite kanıtı**. Etsy'nin 2025'te "kendi tasarımın olmalı" kuralı ve MakerWorld/MyMiniFactory'nin ticari baskı lisansları, "lisanslı modeli yerel yazıcıya bastırma" ihtiyacını pazarın kendisi doğruluyor. Ancak yatırımcı incelemesinde bugün düşecek noktalar var: **lisanslı dosyalar büyük olasılıkla herkese açık**, ölçüm (analitik) yok, CI/staging/yedek/izleme yok, kazanç dağıtımı atomik değil, yasal altyapı (şirket, mesafeli satış, kullanım koşulları, 6493 cüzdan riski) eksik, ana sayfanın vaat ettiği "modelini yükle → teklif al" akışı henüz yok.

## 1. Konumlandırma ve kama (wedge)
- **Söz:** "Dosyanı yükle ya da lisanslı katalogdan seç; adet ve teslim tarihini gir; yerel yazıcı ağı basıp söz verilen günde teslim etsin."
- **Kama:** (1) B2B toplu/tarihli üretim (maket, promosyon, prototip, okul), (2) Etsy sonrası **lisanslı baskı** boşluğu.
- **Rakiplerden ders:** 3D Hubs hobi arzından profesyonel ağa geçti ve B2B'den para kazandı (Protolabs 280 M$'a aldı) → yazıcı seviyeleri + kalite puanı. Shapeways iflasında IP/veri kaybı pazaryerini öldürdü → tasarımcı dosyası dışa aktarma/yedek garantisi. Craftcloud CAC'yi içerikle düşürdü → SEO/içerik motoru. Xometry'de yönetilen pazaryeri marjı ~%35 → bizim gizli %10 komisyon düşük.
- **En büyük tehdit:** Bambu Lab'ın (MakerWorld) baskı hizmetine dikey girmesi. Savunma: yerel B2B ilişkiler, tarih garantisi, çok markalı katalog.

## 2. Kuzey yıldızı ve ölçülecek metrikler
**Kuzey yıldızı: Likidite** — bir bölgede açılan partinin 2 saat içinde kabul edilme ve `ship_by`'a zamanında kargolanma oranı.
- Gelir: GMV, net gelir, etkin take rate, AOV, sipariş başına adet, ≥10 adetli sipariş payı, acil fark payı.
- Talep: huni (görüntüleme → yapılandırma → sepet → teklif → ödeme), 90 günde 2. sipariş, aylık GMV kohortları, kanal bazlı CAC (UTM).
- Arz: aktif yazıcı (bölge), teklif kabul süresi/oranı, zamanında kargo, foto onay oranı, kusur/iade, yazıcı başına aylık kazanç.
- Katalog: model sayısı, ticari lisanslı model payı, model başına dönüşüm, tasarımcı kazancı.
- Referans eşik (a16z): talep tarafı GMV tutundurması 1. ay ~%66–70, 12. ay ~%30; arz tarafı 12. ay %45–50.

## 3. Açık kararlar (kurucunun vermesi gerekenler)
| # | Karar | Seçenekler / öneri | Neyi etkiler |
|---|---|---|---|
| K1 | **Satıcı mı, aracı mı?** | Öneri: **satıcı olarak ShapeBazaar** (alıcıya tam tutar üzerinden fatura; yazıcı alt yüklenici, tasarımcı lisans veren; cüzdan → "hakediş", para yükleme/transfer yok). Alternatif: aracı + PayTR Pazaryeri (bölünmüş ödeme). **[avukat][mm]** | 6493 riski, fatura akışı, cüzdan kodu, kazanç formülü |
| K2 | Komisyon (take rate) | Bireysel %15–20, B2B toplu %8–12, acil farktan pay, kargo marjı; bugün gizli %10 | `printPricing.ts`, gelir modeli |
| K3 | Zamanlayıcı altyapısı | Vercel Pro (saatlik cron) **ya da** Supabase `pg_cron` (+ `pgmq`) / Inngest | teklif süresi, otomatik teslim onayı, bildirimler |
| K4 | Analitik aracı | Öneri: **PostHog (AB barındırma)** — web+mobil, huni, feature flag, A/B tek pakette | KVKK rıza metni |
| K5 | "%30 KDV/vergi payı" | Kaldırılmalı; yazıcının vergi durumuna göre (esnaf muafiyeti / şahıs şirketi / fatura) **[mm]** | `earnings.ts` |
| K6 | Lisans türleri | Mevcut Standart/Çoklu/Açık → "Platform Baskı Lisansı" (kişisel / ticari / toplu, baskı başına telif) **[avukat]** | yükleme, sepet, kazanç |

## 4. Fazlar

### Faz A — Kanamayı durdur (0–2 hafta) · güvenlik, para, açık hatalar
> **Durum (Aralık 2026):** ✅ = kodlandı ve test edildi (canlıya alma: 016 + 017 → kod → 018). Sentry hesap/DSN, zamanlayıcı K3 kararı, PITR panel kontrolü bekliyor.

| Madde | Etiket | Öncelik | Efor |
|---|---|---|---|
| ✅ **Model dosyaları:** canlıda `select public from storage.buckets where id='model-files'`; public ise private yap. Görüntüleyiciyi kısa süreli imzalı URL'ye (geçici) geçir; `security_audit.sql`'e bucket kontrolü ekle. (Kod yorumu "bucket public" diyor; web/mobil `getPublicUrl` kullanıyor → ücretli STL'ler indirilebilir) | [kod] | P0 | M |
| ✅ **İletişim formu:** kullanıcının yazdığı adrese giden otomatik yanıtı kaldır (spam/oltalama aracı), HTML kaçışı, Turnstile + oran sınırı (`api/contact/route.ts`) | [kod] | P0 | S |
| ✅ **Kazanç dağıtımı atomik:** `confirm-delivery` tek SQL fonksiyonunda tek işlem + `(ref_order_id,user_id,type)` tekil kısıt + bakiye mutabakat sorgusu | [kod] | P0 | M |
| **Teklif süresi:** 2 saatlik teklif, günde bir çalışan cron'la 22 saate kadar bekliyor (`vercel.json` 02:00) → K3'e göre sık zamanlayıcı | [kod] | P0 | S |
| ✅ Ödemede 401 → girişe yönlendir, sepeti koru; ham İngilizce API hatalarını i18n kodlarına çevir | [kod] | P0 | S |
| ✅ EN'de USD gösterimi sabit kurla (45) ama tahsilat ₺ → para birimini dilden ayır, şimdilik her yerde ₺ (ya da "≈$ · ₺ tahsil edilir") | [kod] | P0 | S |
| ✅ Admin KPI'ları son 50 siparişten hesaplanıyor → sunucuda tüm veriden; sipariş listesine sunucu sayfalaması | [kod] | P0 | M |
| Sentry (web + mobil) + kök ErrorBoundary + callback/iade "İADE GEREKLİ" alarmı | [kod] | P0 | S |
| Supabase PITR/yedek durumunu kontrol et, aç; geri dönüş runbook'u | [kurucu][kod] | P0 | S |
| ✅ Metin düzeltmeleri: ana sayfa metadata "Türkiye geneli/nationwide", "thousands of models", kök başlık "Print Farm Network", robots sitemap'te www | [kod] | P0 | S |
| ✅ 3MF açılmış boyut sınırı (zip bombası), `admin/setup` sayfasını kaldır, `partner/jobs/list` teklif kabulünden önce adresi gizle | [kod] | P1 | S |

### Faz B — Temel (2–6 hafta) · ölçüm, kalite güvencesi, yasal zemin
**Mühendislik altyapısı**
| Madde | Etiket | Öncelik | Efor |
|---|---|---|---|
| ✅ (lint engellemiyor) GitHub Actions CI: web tsc + lint + `npm test` + `next build`, mobil tsc + `expo export`, i18n eşitlik | [kod] | P0 | M |
| Staging Supabase projesi + Vercel preview env'leri; migration iş akışına staging→prod onayı; secret'ları ayır | [kod][kurucu] | P0 | M |
| ✅ (Prettier/Renovate/LICENSE hariç) Kökteki 109 eski kopya dosyayı sil (eski iyzico dahil); 74 lint hatasını kapat; Prettier, Renovate, LICENSE | [kod] | P1 | S |
| ✅ (route testleri + SQL testleri; yerel Supabase CLI/seed yok) API route testleri (vitest; ödeme, callback, iade, kazanç, çekim) + RLS testleri (pgTAP) + yerel Supabase CLI + seed | [kod] | P1 | L |
| ✅ (CSP uygulanıyor + HSTS; dağıtık oran sınırı yok) Oran sınırı (Upstash/Vercel WAF), CSP/HSTS başlıkları | [kod] | P1 | S |

**Ölçüm**
| Madde | Etiket | Öncelik | Efor |
|---|---|---|---|
| Analitik (K4) + çerez/rıza bandı + huni olayları (web + mobil); UTM yakalama | [kod] | P0 | M |
| ✅ (take rate, zamanında kargo, sorun oranı, otomatik onay, yazıcı performansı — son 90 gün, 026; kohort/likidite yok) Admin metrik paneli: GMV, take rate, kohortlar, likidite, zamanında teslim | [kod] | P0 | M |

**Lisans ve yasal zemin (ürün tarafı)**
| Madde | Etiket | Öncelik | Efor |
|---|---|---|---|
| ✅ (sayfa + web/mobil onay kutusu + sürüm/zaman kaydı (023) + e-postada sürüm; metin avukat onayı bekliyor) Ön bilgilendirme formu + mesafeli satış sözleşmesi: sepette onay kutusu, sipariş anında metin kaydı, e-posta | [avukat][kod] | P0 | M |
| Kullanım Koşullarını baştan yaz (FM, yasaklı ürün, ayıplı mal, sorumluluk); gizlilik metnindeki `[ŞİRKET ÜNVANI]` vb. yer tutucular | [avukat] | P0 | M |
| ✅ (beyan + kaynak + NC engeli; lisans türleri K6'yı bekliyor) Lisans modeli (K6): yüklemede telif/hak beyanı, kaynak/atıf alanı, CC-NC engeli; lisansı sunucuda uygula (adet sınırı/ticari fiyat) + test; siparişe lisans kanıtı (no + e-posta) | [kod][avukat] | P0 | M |
| ✅ (form, kuyruk, tekrar ihlal sayısı; itiraz akışı ve politika metni avukatla) Bildirim-kaldırma: şikâyet formu, admin kuyruğu, itiraz, tekrar ihlal politikası | [kod][avukat] | P0 | M |
| ✅ (sayfa + yükleme beyanı + admin onay kontrol listesi; oyuncak/CE sorusu açık) Yasaklı ürün listesi (silah parçası vb.) + yükleme moderasyonu | [kurucu][kod] | P0 | S |
| KVKK: yurt dışı aktarım standart sözleşmesi + Kurul bildirimi (Supabase/Vercel/Resend), İYS | [avukat][kurucu] | P0 | S |

**Operasyon**
| Madde | Etiket | Öncelik | Efor |
|---|---|---|---|
| ✅ (e-posta; hatırlatma K3'ü bekliyor) Yazıcıya teklif bildirimi (e-posta; sonra push/WhatsApp) + süre dolmadan 30 dk hatırlatma | [kod] | P0 | M |
| ✅ (günlük cron, web formu, admin kuyruğu (024); mobil form yok, iade elle) Otomatik teslim onayı (kargo + 7 gün) + "Sorun bildir" (fotoğraflı) + admin anlaşmazlık/iade kuyruğu | [kod] | P1 | M |
| ✅ (günlük cron, alıcıya tek e-posta + admin özeti (025)) Gecikme izleme: `ship_by` aşan partiler için admin uyarısı + alıcı bilgilendirme | [kod] | P1 | M |
| ✅ (alanlar + VKN/TCKN doğrulaması; havale/proforma yok) Kurumsal fatura alanları (ünvan/VKN/vergi dairesi) + havale/EFT/proforma | [kod] | P1 | M |

### Faz C — Ürün-pazar uyumu (1–3 ay) · ana sayfanın vaadini gerçekleştir
| Madde | Etiket | Öncelik | Efor |
|---|---|---|---|
| **Kendi dosyanla anlık teklif (10-D):** alıcının katalog dışı (özel) modeli → sunucuda geometri → adet + tarih → teklif → ödeme; dosya yalnız atanan yazıcıya. Hero "Modelini yükle" düğmesi buna bağlanır | [kod] | P0 | L |
| `/business` kurumsal sayfa + RFQ formu (dosya, adet, tarih) + admin kuyruğu | [kod] | P1 | M |
| Yazıcı seviyeleri (Bronz/Gümüş/Altın, test kiti puanı) + kalite puanı (zamanında kargo, foto ret, şikâyet, kabul oranı) → planlayıcıda öncelik | [kod][kurucu] | P1 | M |
| Kapasite rezervasyonu (ödeme anında TTL'li kilit) + bölge filtreli yazıcı sorgusu | [kod] | P1 | M |
| Kargo entegratörü (Yurtiçi/Aras/MNG/HepsiJet), platform öder, desi bazlı ücret, takip webhook'u | [kod][kurucu] | P1 | L |
| SEO: model/katalog sunucuda çizim + JSON-LD (Product/Offer/AggregateRating, Organization, Breadcrumb), `x-default`, `title_en` meta, dinamik OG görseli, sitemap'ten alıcı profilleri çıkar | [kod] | P1 | M |
| Katalog filtreleri URL'de; malzeme/lisans/ölçü filtreleri; tam metin arama (pg_trgm/FTS) + `.or()` girdi kaçışı | [kod] | P1 | M |
| Ana sayfada güven: onaylı baskı fotoğrafı vitrini, yalnız gerçek sayaçlar, SSS; boş blog linkini gizle | [kod] | P1 | S |
| Tasarım sistemi: renk token'ları, Modal/Toast/EmptyState/Skeleton; `alert/confirm` yerine; `loading/error/not-found.tsx`; `next/image`; a11y turu | [kod] | P1 | M |
| Gömülü metinleri i18n'e taşı (`isTR ?` üçlüleri, admin test formu) | [kod] | P2 | S |

**Mobil (aynı faz, paralel)**
| Madde | Etiket | Öncelik | Efor |
|---|---|---|---|
| Mağaza çıkışı: **Sign in with Apple** (Google girişi olduğu için zorunlu), ikon/splash, `userInterfaceStyle: light`, `eas init` + env + submit, sürüm 1.0.0, privacy manifest + gizlilik etiketleri, demo hesap | [kod][kurucu] | P0 | M |
| expo-updates (fingerprint, preview/production kanalı) | [kod] | P1 | S |
| Universal/App Links (AASA + assetlinks web'de) + paylaş düğmesi; şifre sıfırlama https'e | [kod] | P1 | M |
| Push altyapısı (`push_tokens` migration, sunucu `lib/push.ts`) + alıcı bildirimleri (ödeme, foto, kargo, teslim hatırlatma) | [kod] | P1 | M |
| Partner API'lerini Bearer'a geçir (`createRequestClient`) + testler → **mobil Yazıcı sekmesi**: teklif kabul/ret (push), kamerayla foto, barkodla kargo | [kod] | P1 | L |
| jest-expo testleri (`parsePaymentResult`, `cartPayload`, `apiPost`) + Maestro E2E | [kod] | P1 | M |
| Ana sayfa sayfalama/hata durumu, toplu sipariş tanıtımı; expo-image; 3D dosya önbelleği + `dispose()`; TanStack Query + offline | [kod] | P2 | M |

### Faz D — Yatırım hazırlığı (A–C ile paralel, kurucu ağırlıklı)
| Madde | Etiket | Öncelik | Efor |
|---|---|---|---|
| Şirket kuruluşu (A.Ş. önerisi), ETBİS, yer tutucuları doldur | [kurucu][mm] | P0 | M |
| K1 kararı ve cüzdanın buna göre yeniden kurulması (hakediş ya da PayTR Pazaryeri) | [avukat][mm][kod] | P0 | L |
| **Kurucu Yazıcı programı:** İstanbul/Ankara/İzmir'de 10'ar yazıcı, ücretli test kiti, 3 ay komisyonsuz; kanallar: DonanımHaber/Technopat, Discord/Telegram, Etsy/Trendyol baskı dükkânları, filament bayileri, Fablab'lar | [kurucu] | P0 | M |
| **B2B dış satış:** 100 hedef (maket ofisleri, promosyon ajansları, okullar/robotik takımları, KOBİ prototip), "48 saatte tarihli teklif" + numune kiti + tek sayfalık tanıtım | [kurucu] | P0 | M |
| Tasarımcı edinme: 30 Türk tasarımcı + Printables/Cults'ta ticari lisans satanlar ("%90 pay, dosyan alıcıya verilmez") | [kurucu] | P1 | M |
| Pitch deck v1 + 36 aylık finansal model (TAM/SAM/SOM aşağıdan yukarı) | [kurucu] | P0 | M |
| Veri odası: cap table, kurucu IP devri + vesting, ESOP, sözleşmeler, KVKK envanteri, metrik paneli dışa aktarımı, `SECURITY.md` özeti | [kurucu][avukat] | P1 | M |
| Fon takvimi: TÜBİTAK 1812 BiGG (2027 çağrısı), KOSGEB GDP, teknokent; görüşme listesi: Revo (seed), Collective Spark, StartersHub, İTÜ Çekirdek/ARI | [kurucu] | P0 | S |
| Kurucu ortak / ilk ekip arayışı (operasyon-büyüme) — tek kurucu yatırımcı riski | [kurucu] | P0 | L |
| Sigorta (ürün sorumluluk, gönderi), yazıcı ortaklık sözleşmesi + veri işleme taahhüdü, yazıcı vergi rehberi | [kurucu][avukat][mm] | P1 | S |
| Destek: WhatsApp Business, yardım merkezi/SSS, 24 saat yanıt hedefi | [kurucu] | P1 | S |

### Faz E — Ölçek ve gelir (3–6 ay)
| Madde | Etiket | Öncelik | Efor |
|---|---|---|---|
| Arka plan iş altyapısı (K3): teklif atama, e-posta tekrar denemesi, geometri, otomatik onay | [kod] | P1 | M |
| Sunucuda önizleme üretimi: düşük poligon, filigranlı GLB (public) — orijinal yalnız atanmış yazıcıya 15 dk imzalı URL; `file_access_log`; dosya sürümleme/hash + yeniden onay | [kod] | P1 | L |
| Ödeme sağlayıcı soyutlaması (`PaymentProvider` + `payments` tablosu) | [kod] | P1 | M |
| Para birimi modeli (`currency`, minor units, kur anlık görüntüsü), ülke tablosu, uluslararası adres şeması | [kod] | P1 | L |
| Vergi kırılımı + e-Arşiv/e-Fatura (Paraşüt/Logo/Foriba) | [kod][mm] | P1 | L |
| Komisyonun yeniden tasarımı (K2), sunucuda + test | [kod] | P1 | M |
| Yazıcı Pro / Tasarımcı Pro abonelikleri | [kod] | P2 | M |
| Tasarımcı analitiği (model hunisi, bekleyen kazanç), yazıcı takvimi/kapasite doluluğu, favoriler, yeniden sipariş, kayıtlı adresler | [kod] | P2 | M |
| Admin'i alt sayfalara böl, CSV dışa aktarma, denetim kaydı, alt admin rolleri | [kod] | P2 | L |
| İçerik/SEO motoru: şehir sayfaları (yalnız yazıcı olan şehirler), malzeme fiyat hesaplayıcı, "X'i bastır" rehberleri; referans programı | [kod][kurucu] | P1 | M |
| Tasarımcı dosyası dışa aktarma/yedek garantisi | [kod] | P1 | S |

### Faz F — Uluslararası (6–12+ ay, TR'de ürün-pazar uyumundan sonra)
Önkoşul: 3 şehirde ≥%95 zamanında teslim + tekrar eden B2B müşteriler.
| Madde | Etiket | Öncelik | Efor |
|---|---|---|---|
| AB pilotu (Almanya veya Hollanda): AB şirketi, Stripe Connect (pazaryeri + KYC), OSS KDV, GPSR, DSA, GDPR, 14 gün cayma, Almanca | [kurucu][avukat][mm][kod] | P2 | L |
| DMCA temsilci kaydı, DSA/GPSR süreçleri | [avukat] | P2 | S |
| Uluslararası kargo (EasyPost/Shippo) | [kod] | P2 | L |
| Fulfillment API + "bastır" widget'ı (tasarımcının kendi sitesi için) | [kod] | P2 | L |
| IP sahipleriyle resmi lisanslı baskı anlaşmaları | [kurucu] | P2 | L |
| Körfez (BAE) B2B; görünmez filigran / G-code teslimi | [kurucu][kod] | P2 | L |

## 5. Önerilen ilk sprint (kod, ~1–2 hafta)
1. Bucket kontrolü + imzalı URL'ye geçiş + `security_audit.sql` kontrolü
2. İletişim formu düzeltmesi
3. `confirm-delivery` atomik SQL fonksiyonu + test
4. Ödeme 401 / i18n hata kodları, EN para birimi gösterimi, metin düzeltmeleri
5. Sentry + CI (GitHub Actions)
6. Admin KPI'larının sunucuya taşınması
Kurucunun aynı haftada: K1–K5 kararları, Supabase PITR kontrolü, avukat/mali müşavir görüşmesi, şirket kuruluşu başlangıcı.

## 6. Pazar özeti
- Küresel eklemeli üretim 2025: 24,2 milyar $, hizmetler ≈%48 (≈11,6 milyar $), hizmetler +%15,5 (Wohlers 2026; diğer raporlar daha düşük, ör. AM Research 16 milyar $).
- TAM ≈ polimer ağırlıklı baskı hizmetleri; SAM (TR + MENA/Balkanlar) aşağıdan yukarı hesaplanmalı — onlarca milyon $ düzeyi (varsayım); SOM örneği: 3 yılda 150 aktif yazıcı, 20 bin sipariş × 1.500 ₺ ≈ 30 M₺ GMV (yöntem gösterimi, doğrulanmadı).
- Türkiye'de 700–1.000+ ticari baskı işletmesi (tek kaynak, doğrulanmadı). Lisanslı katalog + yerel üretim + toplu sipariş birleşiminde doğrudan yerel rakip bulunmadı.
- Türkiye girişim yatırımları 2025: 360 anlaşma, 1,4 milyar $ (KPMG/startups.watch).

## 7. Kaynaklar (ekip raporlarından)
Wohlers Report 2026; Xometry FY2025; a16z "GMV Retention" (2022); Point Nine Funding Napkin (2018); KPMG Türkiye Startup Yatırımları 2025; TÜBİTAK 1812 duyuruları (2026); KOSGEB GDP 2026; Tom's Hardware/TCT (Etsy kuralı, MMF Premium Merchant, 2025); Bambu Lab/MakerWorld ticari lisans (2025); BusinessWire (Protolabs–3D Hubs, 2021); 3DPrintingIndustry/TCT (Shapeways, 2024); Webrazzi (Co Print, 3Durak); tech.eu (Revo, 2025); PayTR Pazaryeri çözümü; Mesafeli Sözleşmeler Yönetmeliği (2014) ve 2026 Danıştay kararı haberleri; Aracı Hizmet Sağlayıcı Yönetmeliği (2022); TCMB ödeme kuruluşları (6493); KVKK standart sözleşme bildirimi; GPSR (osborneclarke). Çoğu ikincil kaynaktır; resmi metinden doğrulanmalı.

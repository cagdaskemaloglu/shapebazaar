# Görev: Yazıcı ortağına yasal ödeme altyapısı (hazırlık)

> Bu metin başka bir Claude oturumuna doğrudan yapıştırılmak üzere yazıldı. Aralık 2026'daki hukuk/mali
> değerlendirme konuşmasının sonucudur. Kesin oranlar **mali müşavir onayı bekliyor**; bu görev yapıyı kurar,
> paranın dağılımını değiştirmez.

## Bağlam
ShapeBazaar'da alıcı ödemeyi PayTR ile yapar ve tutarın tamamı platforma gelir. Siparişi ev kullanıcısı
**yazıcı ortağı** kendi cihazı, filamenti ve emeğiyle basıp kargolar. Teslim onayında kazanç "cüzdana" yazılır,
ortak IBAN'ına çekim talep eder. Bugünkü formül (`packages/shared/src/pricing/earnings.ts`): yazıcının satış
bedelinden %10 platform komisyonu (`PRINTER_PLATFORM_FEE_RATE`) ve sabit **%30 "KDV/vergi payı"**
(`PRINTER_TAX_DEDUCTION_RATE`) düşülür, %60'ı yazıcıya kalır; kargo ayrıca iade edilir.

## Bu konuşmada netleşen yön
1. **ShapeBazaar satıcıdır** (STARTUP-PLANI K1 önerisi). Alıcıya tam tutar üzerinden fatura keser.
2. **Yazıcı ortağı fason üretim alt yüklenicisidir; ilişki "cihaz kiralama" değildir.** Arayüz metinlerinde,
   sözleşme taslaklarında ve dokümanlarda "kiralama" dili kullanılmaz; "baskı/fason üretim hizmeti" denir.
3. **Ödeme, ortağın vergi durumuna bağlıdır.** Üç durum var:
   - `registered`: vergi mükellefi (şahıs işletmesi/şirket). Bize e-Arşiv fatura keser. En temiz yol.
   - `exempt`: esnaf muafiyeti belgeli. Biz gider pusulası düzenleyip stopaj keseriz. 3D baskının kapsama
     girip girmediği **müşavire soruldu, belirsiz**.
   - `none`: kaydı yok. **Düzenli ödeme yapılmaz.** Hakediş birikebilir ama durum `registered` ya da `exempt`
     olup admin doğrulayana kadar çekilemez.
4. **Sabit %30 kesinti doğru model değil** (K5). Satışın KDV'si platformun yükümlülüğüdür ve yazıcının payından
   kesilmez; kesinti yazıcının durumuna göre olmalı. **Ama yeni oranlar müşavir onayına kadar uygulanmaz.**
5. **"Cüzdan" = hakediş.** ShapeBazaar'ın ortağa borcunun gösterimidir. Para yükleme, kullanıcılar arası
   transfer ve **hakedişi sipariş ödemesinde kullanma yoktur ve eklenmeyecek** (6493 ödeme hizmetleri riski).
   Ödeme yalnızca ortağın **kendi adına kayıtlı IBAN**'ına yapılır.
6. Genç yazıcılar için şahıs işletmesi açmayı kolaylaştıran bir rehber (genç girişimci istisnası vb.) verilecek;
   içerik müşavir onayına kadar yayına alınmaz.

## Yapılacaklar (sırayla)
**T1. Metin düzeltmesi (küçük, hemen).** `apps/web/messages/{tr,en}.json` içindeki `walletDesc`
("Sipariş ödemelerinde kullanabilirsiniz") gerçek değil: böyle bir özellik yok ve 6493 açısından yanlış bir vaat.
Şöyle değiştir: "Teslim onaylanan siparişlerden doğan hakedişiniz; IBAN'ınıza çekebilirsiniz." Yazıcı ve tasarımcı
panelinde kullanıcıya görünen "Cüzdan/Bakiye" ifadelerini "Hakediş" diline çevir (web + mobil, TR/EN eşit).
Kod içi isimler (`wallet_balance` vb.) değişmez. Hiçbir metinde "kiralama" geçmediğini doğrula.

**T2. Yazıcı vergi profili (migration + API + arayüz).**
- Yeni migration `019_partner_tax_profiles.sql` (idempotent): `partner_tax_profiles` tablosu.
  - Alanlar: `user_id` PK → `profiles`; `status` (`registered|exempt|none`); `legal_name`; `tckn` ya da `vkn`;
    `tax_office`; `exemption_certificate_no`; `is_vat_registered` (bool); `verified_at`; `verified_by`;
    `created_at`/`updated_at`.
  - RLS: kullanıcı yalnızca kendi satırını okur. **Kullanıcıya INSERT/UPDATE/DELETE yetkisi yok.** Yazma sunucu
    API'sinden service-role ile yapılır.
  - Kullanıcı bilgisini değiştirirse `verified_at` sıfırlanır. Doğrulamayı yalnızca admin yapar.
- TCKN/VKN algoritmik doğrulaması `packages/shared` içinde, vitest testli.
- Web yazıcı panelinde **tek sayfa** form, admin panelinde doğrulama ekranı. Tüm metinler i18n'de.
- Bu veriler hassastır: `profiles`'a kolon eklemek yerine ayrı tablo; `select("*")` yok; KVKK metnine
  "vergi kimlik bilgisi" eklenmesi gerektiğini ROADMAP'e not düş.

**T3. Çekim kapısı (DB fonksiyonu, istemciye güvenme).** Migration ile `request_withdrawal(...)`'ı
`CREATE OR REPLACE` et. `printer_partner` rolü için çekim şu durumda reddedilir: vergi profili yoksa,
`status = 'none'` ise ya da `verified_at` boşsa. İstek API atlanıp doğrudan çağrılsa da geçmemeli. Hata mesajı
i18n anahtarıyla eşlensin. Tasarımcı tarafına şimdilik dokunma (müşavir sorusu açık). Bunu
`supabase/tests/` altında bir SQL testiyle kanıtla. `docs/DATABASE.md` §5'e deploy sırasını yaz
(migration → kod).

**T4. Kazanç yapısını hazırla, oranları değiştirme.** `earnings.ts`'te yazıcı vergi kesintisini durum
parametreli tek bir fonksiyona taşı (ör. `printerTaxDeduction(saleK, status)`). **Şimdilik her durum bugünkü
%30 sonucunu birebir üretsin.** Mevcut testler aynı kalsın; yapının aynı sonucu verdiğini gösteren test ekle.
Sabitlerin yanına `// MÜŞAVİR ONAYI BEKLİYOR (docs/HUKUK-MALI-SORULAR.md §2)` yaz. Dağıtılan toplamın tahsil
edileni aşmadığını gösteren mevcut güvence bozulmasın.

**T5. Dokümanlar.**
- `DECISIONS.md`'ye tarihli karar: satıcı model, fason alt yüklenici, kiralama dili yok, vergi durumuna bağlı
  ödeme, cüzdan = hakediş, hakediş siparişte kullanılmaz.
- `STARTUP-PLANI.md`: K1 = "satıcı model seçildi (müşavir teyidi bekliyor)", K5 = "yapı hazır, oranlar
  müşavirde".
- `ROADMAP.md`'ye ilerleme ve açık işler.
- `docs/HUKUK-MALI-SORULAR.md` bu dalda yoksa oluşturma; ROADMAP'te "müşavir soru listesi" diye an.

## Yapma (müşavir cevabından sonra)
Gerçek oran değişikliği; e-Arşiv / e-Gider Pusulası entegrasyonu; stopaj raporu ve muhtasar dökümü; aylık toplu
ödeme; aracı modele (PayTR Pazaryeri) geçiş; yazıcı vergi rehberini yayına alma; yazıcı ortaklık sözleşmesinin
son metni.

## Kurallar ve bitti tanımı
`CLAUDE.md`'deki altın kurallar geçerli (özellikle 1, 2, 3, 6, 8). Bitirmeden önce şunları çalıştır:
`npx tsc --noEmit` (web + mobil), `npm run build` (apps/web), `npm test`, `node scripts/check-i18n.mjs`,
`bash supabase/tests/run.sh`. Sonuçta **çalıştırılıp doğrulananı** ve **yalnızca yazılanı** (ör. canlı DB'ye
uygulanmadı, cihazda denenmedi) ayrı ayrı yaz.

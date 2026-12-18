# Mali Müşavir ve Avukat İçin Soru Listesi

> Aralık 2026 · Yazıcı ortağına ödeme, fatura akışı ve cüzdan konusunda görüşmeye götürülecek sorular.
> **[mm]** = mali müşavir, **[av]** = avukat. Görüşmeden sonra cevaplar `DECISIONS.md`'ye tarihli olarak işlenir;
> kod tarafındaki karşılıkları `STARTUP-PLANI.md` K1/K5 ve `packages/shared/src/pricing/earnings.ts`.

## 0. Danışmana anlatılacak akış (1 dakikalık özet)

1. Alıcı web/mobilde bir 3D model seçer (malzeme, renk, ölçek, adet) ve PayTR ile kartla öder. Tutarın tamamı ShapeBazaar'a gelir.
2. Ödeme onaylanınca sipariş, alıcının bölgesindeki **onaylı yazıcı ortaklarının** (çoğu ev kullanıcısı) iş havuzuna düşer. Ortak işi alır ve kendi yazıcısı, kendi filamenti ve kendi emeğiyle basar.
3. Ortak her ürün için en az 2 fotoğraf yükler, admin onaylar, ortak paketleyip **kargolar**. Kargo bedelini ortak öder, sonra ona iade edilir.
4. Alıcı teslimi onaylayınca kazançlar platform içi "cüzdana" yazılır, ortak IBAN'ına çekim talep eder ve admin elle öder.
5. Bugünkü yazıcı kazancı formülü: *yazıcının satış bedeli* (satır tutarı − tasarım ücreti) üzerinden **%10 platform komisyonu + %30 "KDV/vergi payı"** düşülür, kalan **%60** yazıcıya gider; kargo ücreti ayrıca iade edilir. Tasarımcıya tasarım ücretinin %90'ı.
6. Tasarımcılar model dosyasını yükler ve baskı başına tasarım ücreti (telif/lisans bedeli) alır.

**Bizim önerdiğimiz kurgu:** ShapeBazaar **satıcıdır**: alıcıya tam tutar üzerinden fatura keser. Yazıcı ortağı **fason üretim alt yüklenicisidir** (kiralama değil). Tasarımcı **lisans verendir**. "Cüzdan", ShapeBazaar'ın ortaklara olan borcunun (**hakediş**) gösterimidir; para yükleme ya da kullanıcılar arası transfer yoktur.

## 1. Model ve şirket yapısı
1. **[mm][av]** "Satıcı model" (biz satarız, yazıcıdan hizmet alırız) mı, "aracı model" (aracı hizmet sağlayıcı + PayTR Pazaryeri ile bölünmüş ödeme, yazıcı/tasarımcı kendi satışını yapar) mı? Hangisi vergi, sorumluluk ve 6493 açısından bizim için uygun?
2. **[mm]** Satıcı modelde alıcıya kesilecek faturanın kalemleri nasıl olmalı (ürün bedeli, kargo, tasarım/lisans bedeli tek kalem mi, ayrı mı)?
3. **[mm]** Şirket türü (şahıs / limited / A.Ş.) ve e-Fatura/e-Arşiv'e geçiş zorunluluğu, ETBİS kaydı, e-ticaret için gereken diğer kayıtlar.
4. **[mm]** Aracı modele geçersek 2025'ten beri uygulanan e-ticaret stopajı (aracı hizmet sağlayıcının satıcıya ödemesinden kesinti) bizi nasıl etkiler?

## 2. Yazıcı ortağına ödeme (en kritik başlık)
5. **[mm]** Yazıcı ortağından aldığımız şey "fason üretim hizmeti" mi, "mal alımı" mı? (Filament, emek ve kargo ortaktan.) Hangisi olarak belgelenmeli?
6. **[mm]** **Vergi mükellefi ortak** (şahıs işletmesi): bize e-Arşiv fatura keser. Faturadaki tutar KDV dahil mi, hariç mi kurgulanmalı? Hakedişi KDV dahil mi göstermeliyiz?
7. **[mm]** Ev kullanıcısı için hangi mükellefiyet uygun: basit usul mü, gerçek usul mü? 3D baskıyla internet üzerinden (platforma) iş yapmak basit usule engel mi?
8. **[mm]** **Genç girişimci kazanç istisnası** ve Bağ-Kur desteği yazıcı ortaklarımız için uygulanabilir mi? Şartları ve güncel yıllık tutar nedir?
9. **[mm]** **Esnaf muafiyeti** (GVK 9, özellikle "evde üretilen ürünlerin internetten satışı"): 3D yazıcıyla **makineyle** üretim ve **bir platforma (B2B)** satış bu kapsama girer mi? Girerse:
   - gider pusulası (ya da e-Gider Pusulası) mı düzenleyeceğiz?
   - stopaj oranı ne, mal mı hizmet mi sayılır?
   - yıllık hasılat sınırı ne, sınırı aşan ortakla ne yapılır?
10. **[mm]** **Hiçbir vergi kaydı olmayan** bireye düzenli ödeme yapmanın yasal bir yolu var mı? "Arızi ticari kazanç" deneme dönemi ya da düşük hacim için kullanılabilir mi? Kullanılabilirse hangi belge ve kesintiyle?
11. **[mm]** Ödemeyi ortağın kendi adına kayıtlı IBAN'a, aylık toplu olarak yapmamız uygun mu? Belge (fatura/gider pusulası) ödemeden önce mi istenmeli?
12. **[mm]** Bugünkü sabit **%30 "KDV/vergi payı"** kesintisi kaldırılmalı mı? Yerine ortağın durumuna göre ne uygulanmalı (mükellef → kesinti yok, muaf → stopaj, kayıtsız → ödeme yok)?
13. **[mm]** Kargo iadesi: ortağın ödediği kargo bedelini ona geri ödemek ayrı bir belge gerektirir mi? Yoksa kargo hizmetini doğrudan biz mi satın almalıyız (anlaşmalı kargo hesabı)?

## 3. KDV ve fiyatlama
14. **[mm]** Satışlarımızdaki KDV oranı (3D baskı ürünler; genel oran %20 mi?). Sitedeki fiyatlar KDV dahil mi gösterilmeli?
15. **[mm]** KDV mükellefi olmayan (muaf ya da basit usul) ortaktan alımda indirilecek KDV olmaz. Fiyat ve komisyonu buna göre nasıl kurmalıyız?
16. **[mm]** Kurumsal (toplu) siparişlerde fatura (VKN, vergi dairesi), havale/EFT ve proforma süreci.

## 4. Cüzdan ve 6493 (ödeme hizmetleri)
17. **[av]** "Cüzdan" yalnızca bizim ortaklara olan hakediş borcumuzu gösterirse (para yükleme yok, kullanıcılar arası transfer yok, sadece IBAN'a çekim) 6493 kapsamında ödeme/e-para kuruluşu lisansı riski doğar mı?
18. **[av]** Hakedişi **sipariş ödemesinde kullandırmak** (ör. yazıcının kendi bakiyesiyle model satın alması) riski değiştirir mi? (Bugün böyle bir özellik yok; panelde böyle yazan yanlış bir metin var, düzeltilecek.)
19. **[av]** Hakedişin ödenme süresi, uyuşmazlık ve iade durumunda geri alınması (iade sonrası mahsup) için sözleşmede ne yazmalı?

## 5. Tasarımcı ödemesi
20. **[mm]** Tasarımcıya ödenen baskı başına bedel "telif/lisans geliri" mi? Telif kazancı istisnası (GVK 18) 3D model tasarımcılarına uygulanır mı? Stopaj oranı ne, belge olarak gider pusulası mı, serbest meslek makbuzu mu?
21. **[mm]** Yurt dışındaki tasarımcılara ödeme (küresel katalog hedefi): stopaj, çifte vergilendirme anlaşması, ödeme yöntemi.
22. **[av]** 3D model FSEK kapsamında "eser" sayılır mı? Platform baskı lisansının (kişisel / ticari / toplu) sözleşme metni nasıl kurulmalı?

## 6. Sözleşmeler ve sorumluluk
23. **[av]** Yazıcı ortaklık sözleşmesi: bağımsız yüklenici ilişkisi (münhasırlık yok, çalışma saati yok, ekipman ortağın) iş ilişkisi ve SGK riskini yeterince bertaraf eder mi? Kaçınılması gereken uygulamalar neler (zorunlu süre, performans cezası vb.)?
24. **[av]** Kusurlu ürün: alıcıya karşı satıcı olarak biz sorumluyuz (6502, ürün güvenliği mevzuatı). Ortağa rücu, kalite standardı ve fotoğraf kanıtı sözleşmeye nasıl yazılır? Ürün sorumluluk ve gönderi sigortası gerekli mi?
25. **[av]** Kişiye özel üretilen üründe cayma hakkı istisnası; mesafeli satış sözleşmesi ve ön bilgilendirme formu; Kullanım Koşulları'ndaki iade/iptal maddeleri.
26. **[av]** KVKK: ortak alıcının adını, adresini ve telefonunu görüyor. Ortak "veri işleyen" mi? Veri işleme sözleşmesi gerekli mi? Baskı fotoğraflarının kullanım lisansı ortak koşullarına nasıl yazılır?
27. **[av]** Yurt dışı aktarım (Supabase/Vercel sunucuları): KVKK m.9'un güncel şartları ve standart sözleşme bildirimi.

## 7. Kayıt ve saklama süreleri
28. **[mm][av]** Hesap silinince sipariş kayıtlarındaki ad, adres ve telefonu **30 gün sonra** anonimleştiriyoruz. Vergi (VUK) ve mesafeli satış saklama süreleri bunu engeller mi? Hangi alanları ne kadar saklamalıyız?
29. **[mm]** e-Arşiv/e-Fatura ve e-Gider Pusulası için entegratör önerisi (Paraşüt, Logo, Foriba vb.) ve API ile otomatik belge kesme.

## Görüşme sonrası
- Her cevabı tarih ve kaynakla (`[mm] Ad, tarih`) `DECISIONS.md`'ye yaz.
- `STARTUP-PLANI.md` K1 ve K5'i "karar verildi" diye güncelle.
- Oranları `earnings.ts` sabitlerinden değiştir (test ile).

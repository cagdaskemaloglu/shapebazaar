/**
 * Satıcı / veri sorumlusu bilgileri — mesafeli satış ön bilgilendirmesi (`/legal/distance-sales`) ve
 * gizlilik metni (`/privacy`) bu tek kaynaktan doldurulur. Herkese açık bilgidir (sır değil).
 *
 * DOLDURULACAK: `legalName`, `address`, `taxId`, `phone` şirket kuruluş belgelerinden girilmeli (Claude uyduramaz).
 * Boş (null) kaldıkça metinlerde köşeli parantezli yer tutucu görünür; `missingCompanyFields()` eksikleri listeler.
 * Metin değişirse `legal.ts` → `DISTANCE_SALES_VERSION` artırılmalı (siparişte hangi metnin onaylandığı kaydı).
 */
export interface CompanyInfo {
  legalName: string | null; // ticaret unvanı (ör. "Örnek Teknoloji A.Ş.")
  address: string | null;   // tebligat adresi
  taxId: string | null;     // MERSİS no ve/veya vergi dairesi + VKN
  phone: string | null;
  email: string;
  dataRegion: { tr: string; en: string }; // veritabanının bulunduğu bölge (Supabase projesi: ap-southeast-2)
}

export const COMPANY_INFO: CompanyInfo = {
  legalName: null,
  address: null,
  taxId: null,
  phone: null,
  email: "hello@shapebazaar.com",
  dataRegion: { tr: "Avustralya – Sidney, AWS ap-southeast-2", en: "Australia – Sydney, AWS ap-southeast-2" },
};

const PLACEHOLDERS = {
  tr: { legalName: "[ŞİRKET ÜNVANI]", address: "[ŞİRKET ADRESİ]", taxId: "[NUMARA]", phone: "[TELEFON]" },
  en: { legalName: "[COMPANY NAME]", address: "[COMPANY ADDRESS]", taxId: "[NUMBER]", phone: "[PHONE]" },
} as const;

/** Yasal metinlere verilecek değerler (eksik alan → yer tutucu). Anahtarlar mesajlardaki `{…}` adlarıdır. */
export function companyLegalValues(locale: string, info: CompanyInfo = COMPANY_INFO) {
  const ph = locale === "en" ? PLACEHOLDERS.en : PLACEHOLDERS.tr;
  return {
    companyName: info.legalName?.trim() || ph.legalName,
    companyAddress: info.address?.trim() || ph.address,
    companyTaxId: info.taxId?.trim() || ph.taxId,
    companyPhone: info.phone?.trim() || ph.phone,
    companyEmail: info.email,
    dataRegion: locale === "en" ? info.dataRegion.en : info.dataRegion.tr,
  };
}

/** Henüz girilmemiş zorunlu alanlar (boş liste = metinler eksiksiz). */
export function missingCompanyFields(info: CompanyInfo = COMPANY_INFO): Array<"legalName" | "address" | "taxId" | "phone"> {
  return (["legalName", "address", "taxId", "phone"] as const).filter((k) => !info[k]?.trim());
}

/** `t.raw` ile alınan (ICU'dan geçmeyen) metinlerde `{ad}` yerleştirmesi. */
export function fillPlaceholders(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? values[k] : m));
}

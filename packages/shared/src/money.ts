/**
 * Tutar gösterimi. Tahsilat ₺ ile yapıldığı için (PayTR, TL) her dilde ₺ gösterilir — İngilizce sayfada
 * sabit kurla $'a çevirmek, kullanıcıya ödeyeceğinden farklı bir tutar göstermek demekti.
 * Çoklu para birimi geldiğinde (docs/STARTUP-PLANI.md Faz E) burası `currency` parametresi alacak.
 * Kuruş varsa 2 hane, yoksa tam sayı: ₺1.234 / ₺131,12 (tr) · ₺1,234 / ₺131.12 (en).
 */
export function formatTRY(amount: number, locale: string = "tr"): string {
  const n = Math.round((Number(amount) || 0) * 100) / 100;
  return new Intl.NumberFormat(locale === "en" ? "en-GB" : "tr-TR", {
    style: "currency",
    currency: "TRY",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
}

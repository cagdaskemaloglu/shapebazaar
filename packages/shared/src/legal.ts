/**
 * Mesafeli satış: Ön Bilgilendirme Formu + Mesafeli Satış Sözleşmesi onayı.
 *
 * Metin web'de `/[locale]/legal/distance-sales` sayfasında (i18n `distanceSales.*`). Metin her değiştiğinde
 * bu sürüm de değişmeli: siparişe hangi metnin onaylandığı (`orders.legal_version`) ve ne zaman
 * (`orders.legal_accepted_at`, SUNUCU saati) yazılır. Eski sürümle gelen istek reddedilir → istemci metni
 * yeniden göstermeli.
 */
export const DISTANCE_SALES_VERSION = "2026-12-18";

/** Sözleşme sayfasının yolu (dil önekiyle: `/${locale}${DISTANCE_SALES_PATH}`) */
export const DISTANCE_SALES_PATH = "/legal/distance-sales";

export type LegalAcceptanceResult =
  | { ok: true; version: string }
  | { ok: false; code: "LEGAL_NOT_ACCEPTED" | "LEGAL_VERSION_CHANGED" };

/** İstek gövdesindeki `legal` alanını doğrular: `{ accepted: true, version: DISTANCE_SALES_VERSION }` olmalı. */
export function parseLegalAcceptance(input: unknown): LegalAcceptanceResult {
  if (!input || typeof input !== "object") return { ok: false, code: "LEGAL_NOT_ACCEPTED" };
  const { accepted, version } = input as { accepted?: unknown; version?: unknown };
  if (accepted !== true) return { ok: false, code: "LEGAL_NOT_ACCEPTED" };
  if (version !== DISTANCE_SALES_VERSION) return { ok: false, code: "LEGAL_VERSION_CHANGED" };
  return { ok: true, version: DISTANCE_SALES_VERSION };
}

/** İstemcinin ödeme isteğine eklediği onay gövdesi */
export function legalAcceptancePayload(): { accepted: true; version: string } {
  return { accepted: true, version: DISTANCE_SALES_VERSION };
}

/**
 * Giriş sonrası dönüş adresi (`?next=`) yalnız BU sitedeki bir yol olabilir.
 * "/tr/models/x" geçerli; "//kotu.com", "/\\kotu.com", "@kotu.com", "https://kotu.com" reddedilir
 * (aksi halde `${origin}${next}` açık yönlendirmeye dönüşür: "https://site@kotu.com").
 */
export function safeNextPath(next: string | null | undefined, fallback: string): string {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  if (/[\u0000-\u001f]/.test(next)) return fallback;
  return next;
}

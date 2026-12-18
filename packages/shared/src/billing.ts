/**
 * Fatura bilgisi (bireysel / kurumsal). Sunucu (`/api/payment/init`) bu fonksiyonla doğrular; istemci aynı kuralı
 * form içinde gösterir. Kurumsalda vergi kimliği: şirket için 10 haneli VKN, şahıs şirketi için 11 haneli TCKN.
 */
export type BillingInfo =
  | { type: "individual" }
  | { type: "corporate"; companyName: string; taxId: string; taxOffice: string };

/** 10 haneli Vergi Kimlik Numarası (GİB kontrol basamağı algoritması) */
export function isValidVkn(vkn: string): boolean {
  if (!/^\d{10}$/.test(vkn)) return false;
  const d = vkn.split("").map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const tmp = (d[i] + 10 - (i + 1)) % 10;
    sum += tmp === 9 ? 9 : (tmp * 2 ** (10 - (i + 1))) % 9;
  }
  return (10 - (sum % 10)) % 10 === d[9];
}

/** 11 haneli T.C. Kimlik Numarası */
export function isValidTckn(tckn: string): boolean {
  if (!/^[1-9]\d{10}$/.test(tckn)) return false;
  const d = tckn.split("").map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  const d10 = (((odd * 7 - even) % 10) + 10) % 10;
  const d11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return d[9] === d10 && d[10] === d11;
}

export type BillingParse = { ok: true; value: BillingInfo } | { ok: false; code: "INVALID_BILLING"; field: string };

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max + 1) : "");

/** Gövdedeki `billing` alanını doğrular; yoksa ya da bireyselse `{type:"individual"}`. */
export function parseBilling(input: unknown): BillingParse {
  if (input == null) return { ok: true, value: { type: "individual" } };
  const b = input as Record<string, unknown>;
  if (b.type !== "corporate") return { ok: true, value: { type: "individual" } };

  const companyName = clean(b.companyName, 200);
  const taxId = typeof b.taxId === "string" ? b.taxId.replace(/\D/g, "") : "";
  const taxOffice = clean(b.taxOffice, 100);

  if (companyName.length < 2 || companyName.length > 200) return { ok: false, code: "INVALID_BILLING", field: "companyName" };
  if (!(isValidVkn(taxId) || isValidTckn(taxId))) return { ok: false, code: "INVALID_BILLING", field: "taxId" };
  if (taxOffice.length < 2 || taxOffice.length > 100) return { ok: false, code: "INVALID_BILLING", field: "taxOffice" };
  return { ok: true, value: { type: "corporate", companyName, taxId, taxOffice } };
}

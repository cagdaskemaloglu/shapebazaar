/** Sitenin herkese açık adresi (ödeme dönüş URL'leri, e-postalar). Vercel'de NEXT_PUBLIC_SITE_URL tanımlı olmalı. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.shapebazaar.com").replace(/\/+$/, "");

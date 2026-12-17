import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { formatTRY } from "@shapebazaar/shared";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Fiyat gösterimi: her dilde ₺ (tahsilat TL). Ayrıntı: `@shapebazaar/shared` `formatTRY`.
 */
export function formatPrice(amount: number, locale = "tr") {
  return formatTRY(amount, locale);
}

export function formatNumber(n: number) {
  return new Intl.NumberFormat("tr-TR").format(n);
}
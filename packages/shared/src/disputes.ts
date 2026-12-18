/** "Sorun bildir" (024) — alıcının sipariş sorunu bildirimi için ortak kurallar (web route + web/mobil arayüz) */
export const DISPUTE_REASONS = ["damaged", "wrong_item", "quality", "not_received", "other"] as const;
export type DisputeReason = (typeof DISPUTE_REASONS)[number];

export const DISPUTE_MAX_PHOTOS = 4;
export const DISPUTE_MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const DISPUTE_PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
/** Teslim onaylandıktan sonra da bu kadar gün sorun bildirilebilir (ayıp bildirimi; para iadesi adminin kararı) */
export const DISPUTE_AFTER_DELIVERY_DAYS = 30;
/** Otomatik teslim onayı: kargodan bu kadar gün sonra, açık sorun bildirimi yoksa (cron `auto-confirm-delivery`) */
export const AUTO_CONFIRM_DAYS = 7;

export type DisputeInput = { reason: DisputeReason; description: string };

export function validateDispute(reason: unknown, description: unknown):
  { ok: true; value: DisputeInput } | { ok: false; code: "INVALID_REASON" | "INVALID_DESCRIPTION" } {
  if (typeof reason !== "string" || !(DISPUTE_REASONS as readonly string[]).includes(reason)) {
    return { ok: false, code: "INVALID_REASON" };
  }
  const desc = typeof description === "string" ? description.trim() : "";
  if (desc.length < 10 || desc.length > 2000) return { ok: false, code: "INVALID_DESCRIPTION" };
  return { ok: true, value: { reason: reason as DisputeReason, description: desc } };
}

/** Sipariş bu durumda sorun bildirilebilir mi? (kargoda ya da teslimden sonra 30 gün içinde) */
export function canOpenDispute(order: { status: string; delivered_at?: string | null }, now = Date.now()): boolean {
  if (order.status === "shipped") return true;
  if (order.status !== "delivered") return false;
  if (!order.delivered_at) return true;
  return now - Date.parse(order.delivered_at) <= DISPUTE_AFTER_DELIVERY_DAYS * 86_400_000;
}

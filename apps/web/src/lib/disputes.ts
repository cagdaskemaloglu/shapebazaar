/** Ortak kurallar `@shapebazaar/shared` içinde (mobil de kullanır); web içi eski yol korunur. */
export {
  DISPUTE_REASONS, DISPUTE_MAX_PHOTOS, DISPUTE_MAX_PHOTO_BYTES, DISPUTE_PHOTO_TYPES,
  DISPUTE_AFTER_DELIVERY_DAYS, AUTO_CONFIRM_DAYS, validateDispute, canOpenDispute,
} from "@shapebazaar/shared";
export type { DisputeReason, DisputeInput } from "@shapebazaar/shared";

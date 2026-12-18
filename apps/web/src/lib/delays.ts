/**
 * Gecikme kuralı (025, günlük cron `delay-monitor`). Saf fonksiyon → test edilebilir.
 * - Standart sipariş: ödemeden STANDARD_SHIP_DAYS gün sonra hâlâ kargoya verilmemiş (vaat: 3–5 iş günü teslim).
 * - Teslim tarihli sipariş: iptal edilmemiş bir partinin `ship_by`'ı geçmiş ve parti kargolanmamış, ya da
 *   siparişin `due_at`'i geçmiş ve sipariş hâlâ kargoda değil.
 */
export const STANDARD_SHIP_DAYS = 5;

export type DelayOrder = { status: string; order_type: string | null; paid_at: string | null; due_at: string | null };
export type DelayJob = { status: string; ship_by: string | null };
export type LateReason = "standard_overdue" | "batch_overdue" | "due_passed";

const OPEN_ORDER = new Set(["paid", "in_print"]);
const CLOSED_JOB = new Set(["done", "failed"]);

export function lateReason(order: DelayOrder, jobs: DelayJob[], now = Date.now()): LateReason | null {
  if (!OPEN_ORDER.has(order.status) || !order.paid_at) return null;
  if (order.order_type === "scheduled") {
    if (jobs.some((j) => !CLOSED_JOB.has(j.status) && j.ship_by && Date.parse(j.ship_by) < now)) return "batch_overdue";
    if (order.due_at && Date.parse(order.due_at) < now) return "due_passed";
    return null;
  }
  return Date.parse(order.paid_at) + STANDARD_SHIP_DAYS * 86_400_000 < now ? "standard_overdue" : null;
}

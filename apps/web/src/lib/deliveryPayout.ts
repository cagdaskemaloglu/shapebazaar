import type { SupabaseClient } from "@supabase/supabase-js";
import { calcOrderEarnings, splitPrinterEarnings } from "@shapebazaar/shared";

export type DeliveryOrder = { id: string; buyer_id: string; shipping_cost: number };
export type DeliveryResult =
  | { ok: true; credited: number }
  | { ok: false; reason: "not_eligible" | "error" };

export { AUTO_CONFIRM_DAYS } from "@/lib/disputes";

/**
 * Teslim onayı + kazanç dağıtımı (alıcının "Teslim Aldım"ı ve otomatik onay cron'u ortak kullanır).
 * - Kazançlar sunucuda hesaplanır (`packages/shared/src/pricing/earnings.ts`; yazıcı: satırın baskı kısmı
 *   − komisyon − vergi payı + kargo iadesi; tasarımcı: tasarım ücreti × adet × %90).
 * - `payout_order_delivery()` (016) durum geçişini (shipped → delivered, alıcı eşleşmeli) ve TÜM kazançları
 *   TEK İŞLEMDE yazar: biri bile yazılamazsa hiçbiri yazılmaz, sipariş "shipped" kalır.
 * - Her kazancın `payout_key`'i tekildir → çift tıklama / cron ile eşzamanlı onay çift ödeme yapamaz.
 * - Başarılıysa kimin onayladığı (`delivery_confirmed_by`) yazılır (bilgi amaçlı; para işlemi değil).
 */
export async function confirmOrderDelivery(
  admin: SupabaseClient,
  order: DeliveryOrder,
  by: "buyer" | "auto",
): Promise<DeliveryResult> {
  const orderId = order.id;
  const { data: items, error: itemsErr } = await admin
    .from("order_items")
    .select("id, model_id, model_title, model_price, print_cost, item_total, quantity")
    .eq("order_id", orderId);
  if (itemsErr) {
    console.error("[confirm-delivery] order_items okunamadı:", itemsErr);
    return { ok: false, reason: "error" };
  }

  const earnings = calcOrderEarnings(items ?? [], order.shipping_cost);
  const tl = (k: number) => k / 100;
  const shortId = order.id.slice(0, 8);
  const credits: { user_id: string; amount: number; description: string; payout_key: string }[] = [];
  const add = (userId: string, amountK: number, description: string, key: string) => {
    if (amountK > 0) credits.push({ user_id: userId, amount: tl(amountK), description, payout_key: key });
  };

  // ── Yazıcı ortağı kazancı (baskı + kargo iadesi, ayrı kayıtlar: ekstrede ne için ödendiği görünsün) ──
  // Toplu siparişte birden çok iş (parti) olabilir (015): her yazıcı kendi partisinin payını ve kargo payını alır.
  const { data: printJobs } = await admin
    .from("print_jobs")
    .select("printer_id, order_item_id, quantity, batch_no")
    .eq("order_id", orderId)
    .eq("status", "done")
    .order("batch_no");

  const paidJobs = (printJobs ?? []).filter((j) => j.printer_id);
  if (paidJobs.length === 0) {
    console.error("[confirm-delivery] tamamlanmış print_job / printer_id bulunamadı, order:", orderId);
  } else {
    const shares = splitPrinterEarnings(
      items ?? [],
      paidJobs.map((j) => ({ printerId: j.printer_id as string, orderItemId: j.order_item_id, quantity: j.quantity })),
      order.shipping_cost,
    );
    const multi = paidJobs.length > 1;
    for (const [i, sh] of shares.entries()) {
      const batch = paidJobs[i].batch_no ?? i + 1;
      const part = multi ? ` (parti ${batch})` : "";
      add(sh.printerId, sh.printK, `Baskı kazancı — #${shortId}${part}`, `print:${batch}`);
      add(sh.printerId, sh.shippingK, `Kargo ücreti iadesi — #${shortId}${part}`, `ship:${batch}`);
    }
  }

  // ── Tasarımcı kazançları (sipariş birden fazla model içerebilir) ──
  const modelIds = [...new Set((items ?? []).map((it) => it.model_id).filter(Boolean))] as string[];
  const designerOf = new Map<string, string>();
  if (modelIds.length > 0) {
    const { data: models } = await admin.from("models").select("id, designer_id").in("id", modelIds);
    for (const m of models ?? []) if (m.designer_id) designerOf.set(m.id, m.designer_id);
  }
  for (const [i, item] of (items ?? []).entries()) {
    const designerId = item.model_id ? designerOf.get(item.model_id) : undefined;
    if (!designerId) continue;
    const qty = earnings.items[i].quantity;
    add(
      designerId,
      earnings.items[i].designerK,
      `Satış kazancı — ${item.model_title}${qty > 1 ? ` ×${qty}` : ""} (#${shortId})`,
      `design:${item.id}`,
    );
  }

  const { data: result, error: rpcErr } = await admin.rpc("payout_order_delivery", {
    p_order_id: orderId,
    p_buyer_id: order.buyer_id,
    p_credits: credits,
  });
  if (rpcErr) {
    console.error("[confirm-delivery] payout_order_delivery hatası (hiçbir şey yazılmadı):", orderId, rpcErr);
    return { ok: false, reason: "error" };
  }
  if (!result?.delivered) return { ok: false, reason: "not_eligible" };

  const { error: byErr } = await admin.from("orders").update({ delivery_confirmed_by: by }).eq("id", orderId);
  if (byErr) console.error("[confirm-delivery] delivery_confirmed_by yazılamadı (kazançlar yazıldı):", orderId, byErr);
  return { ok: true, credited: Number(result.credited ?? 0) };
}


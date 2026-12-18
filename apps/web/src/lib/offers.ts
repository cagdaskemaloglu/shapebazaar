import type { createAdminClient } from "@/lib/supabase/admin";
import { resolveWeightGrams, INFILL_FACTOR } from "@shapebazaar/shared";
import { findReplacementPrinter, normalizeMaterial, OFFER_TTL_HOURS } from "@/lib/planning";
import { notifyPrintOffers } from "@/lib/offerEmail";

type Admin = ReturnType<typeof createAdminClient>;

export interface OfferedJob {
  id: string;
  order_id: string;
  order_item_id: string | null;
  quantity: number | null;
  offered_to: string | null;
  declined_by: string[] | null;
}

/**
 * Teklifi reddedilen ya da kabul süresi dolan partiyi başka yazıcıya teklif eder; uygun yazıcı yoksa bölgesel havuza
 * ('available') düşürür. Koşullu güncelleme (hâlâ aynı yazıcıya 'offered' ise) → eşzamanlı ret/cron çift işlem yapmaz.
 * Döner: "reoffered" | "pooled" | "skipped" (iş bu arada değişmişse).
 */
export async function reassignOffer(admin: Admin, job: OfferedJob): Promise<"reoffered" | "pooled" | "skipped"> {
  const declined = [...new Set([...(job.declined_by ?? []), ...(job.offered_to ? [job.offered_to] : [])])];

  let next: Awaited<ReturnType<typeof findReplacementPrinter>> = null;
  if (job.order_item_id && job.quantity) {
    const [{ data: order }, { data: item }] = await Promise.all([
      admin.from("orders").select("due_at, city").eq("id", job.order_id).single(),
      admin.from("order_items").select("model_id, material, scale_percent, infill").eq("id", job.order_item_id).single(),
    ]);
    const { data: model } = item?.model_id
      ? await admin.from("models").select("weight_grams, bbox_x_mm, bbox_y_mm, bbox_z_mm, geometry_status").eq("id", item.model_id).single()
      : { data: null };
    if (order?.due_at && item && model?.geometry_status === "ok") {
      const sf = (Number(item.scale_percent) || 100) / 100;
      const inf = INFILL_FACTOR[item.infill ?? ""] ?? 1;
      const daysLeft = Math.floor((new Date(order.due_at).getTime() - Date.now()) / 86400_000);
      next = await findReplacementPrinter(admin, {
        part: {
          x: Number(model.bbox_x_mm) * sf, y: Number(model.bbox_y_mm) * sf, z: Number(model.bbox_z_mm) * sf,
          grams: resolveWeightGrams(model.weight_grams) * sf * inf,
          material: normalizeMaterial(item.material ?? "PLA"),
        },
        quantity: job.quantity,
        daysLeft,
        buyerCity: order.city ?? null,
        exclude: declined,
      });
    }
  }

  const now = Date.now();
  const patch = next
    ? {
        status: "offered", offered_to: next.printerId, declined_by: declined, plates: next.plates,
        offer_expires_at: new Date(now + OFFER_TTL_HOURS * 3600_000).toISOString(),
        ship_by: new Date(now + next.shipByDay * 86400_000).toISOString(),
      }
    : { status: "available", offered_to: null, offer_expires_at: null, declined_by: declined };

  let q = admin.from("print_jobs").update(patch).eq("id", job.id).eq("status", "offered");
  q = job.offered_to ? q.eq("offered_to", job.offered_to) : q.is("offered_to", null);
  const { data, error } = await q.select("id");
  if (error) {
    console.error("[offers] reassign error:", error);
    return "skipped";
  }
  if (!data?.length) return "skipped";
  if (next && "offered_to" in patch && patch.offered_to) {
    await notifyPrintOffers(admin, [{
      order_id: job.order_id, order_item_id: job.order_item_id, quantity: job.quantity,
      offered_to: patch.offered_to, offer_expires_at: patch.offer_expires_at, ship_by: "ship_by" in patch ? patch.ship_by : null,
    }]).catch((e) => console.error("[offers] teklif e-postası:", e));
  }
  return next ? "reoffered" : "pooled";
}

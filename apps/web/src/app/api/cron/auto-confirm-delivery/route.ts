import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isCronRequest } from "@/lib/cronAuth";
import { AUTO_CONFIRM_DAYS, confirmOrderDelivery } from "@/lib/deliveryPayout";

/**
 * Günlük cron (vercel.json): kargoya verilmesinin üzerinden AUTO_CONFIRM_DAYS gün geçmiş, hâlâ "shipped" olan ve
 * AÇIK sorun bildirimi olmayan siparişleri teslim alınmış sayar; kazançları alıcının "Teslim Aldım"ıyla aynı
 * kodla (`confirmOrderDelivery`, tek işlem + tekil anahtarlar) dağıtır. Tekrar çalışması güvenli.
 */
export async function GET(req: NextRequest) {
  if (!isCronRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - AUTO_CONFIRM_DAYS * 86_400_000).toISOString();

  const { data: orders, error } = await admin
    .from("orders")
    .select("id, buyer_id, shipping_cost")
    .eq("status", "shipped")
    .lt("shipped_at", cutoff)
    .order("shipped_at", { ascending: true })
    .limit(200);
  if (error) {
    console.error("[cron/auto-confirm] siparişler okunamadı:", error);
    return NextResponse.json({ error: "load failed" }, { status: 500 });
  }
  if (!orders?.length) return NextResponse.json({ ok: true, confirmed: 0, held: 0, failed: 0 });

  const { data: open, error: dErr } = await admin
    .from("order_disputes")
    .select("order_id")
    .eq("status", "open")
    .in("order_id", orders.map((o) => o.id));
  if (dErr) {
    // Bildirimler okunamazsa hiçbirini onaylama: açık sorunu olan siparişin parası dağıtılmasın
    console.error("[cron/auto-confirm] sorun bildirimleri okunamadı:", dErr);
    return NextResponse.json({ error: "disputes load failed" }, { status: 500 });
  }
  const held = new Set((open ?? []).map((d) => d.order_id));

  let confirmed = 0, failed = 0;
  for (const o of orders) {
    if (held.has(o.id)) continue;
    const r = await confirmOrderDelivery(admin, o, "auto");
    if (r.ok) confirmed++;
    else if (r.reason === "error") failed++;
  }
  return NextResponse.json({ ok: true, confirmed, held: held.size, failed });
}

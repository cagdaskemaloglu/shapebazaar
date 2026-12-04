import { NextRequest, NextResponse } from "next/server";
import { createRequestClient } from "@/lib/supabase/requestClient";
import { createAdminClient } from "@/lib/supabase/admin";
import { calcOrderEarnings } from "@shapebazaar/shared";

/**
 * Müşteri "Teslim Aldım" dediğinde çağrılır.
 * - Siparişin GERÇEKTEN o kullanıcıya ait ve "shipped" durumunda olduğunu doğrular
 * - status='shipped' -> 'delivered' geçişini ATOMİK yapar (WHERE status='shipped'
 *   şartıyla) — bu sayede çift tıklama / route'un iki kez çağrılması çift ödemeye
 *   yol açmaz: sadece geçişi gerçekten yapan istek kazançları dağıtır.
 * - Yazıcı ortağına ve tasarımcı(lar)a kazançlarını cüzdanlarına yansıtır. Tutarlar
 *   `packages/shared/src/pricing/earnings.ts`'ten gelir (yazıcı: satırın baskı kısmı − %10 komisyon − %30 KDV,
 *   + kargo iadesi; tasarımcı: tasarım ücreti × adet × %90).
 */
export async function POST(req: NextRequest) {
  const { orderId } = await req.json();
  if (typeof orderId !== "string" || !orderId) {
    return NextResponse.json({ error: "orderId gerekli" }, { status: 400 });
  }

  // Web: cookie, mobil uygulama: Authorization: Bearer <access_token>
  const { user } = await createRequestClient(req);
  if (!user) {
    return NextResponse.json({ error: "Giriş yapmanız gerekiyor" }, { status: 401 });
  }

  const admin = createAdminClient();

  // Atomik geçiş: sadece hâlâ "shipped" olan VE bu kullanıcıya ait sipariş güncellenir.
  const { data: order, error: updateErr } = await admin
    .from("orders")
    .update({ status: "delivered" })
    .eq("id", orderId)
    .eq("buyer_id", user.id)
    .eq("status", "shipped")
    .select("id, total_amount, shipping_cost, buyer_id")
    .single();

  if (updateErr || !order) {
    // Ya sipariş bu kullanıcıya ait değil, ya zaten "delivered" ya da başka bir
    // durumda (henüz kargoya verilmemiş) — her durumda kazanç TEKRAR dağıtılmamalı.
    return NextResponse.json(
      { error: "Sipariş bulunamadı veya zaten onaylanmış / henüz kargoda değil" },
      { status: 409 }
    );
  }

  const { data: items, error: itemsErr } = await admin
    .from("order_items")
    .select("model_id, model_title, model_price, print_cost, item_total, quantity")
    .eq("order_id", orderId);
  if (itemsErr) console.error("[confirm-delivery] order_items okunamadı:", itemsErr);

  const earnings = calcOrderEarnings(items ?? [], order.shipping_cost);
  const tl = (k: number) => k / 100;

  async function credit(userId: string, amountK: number, description: string, tag: string) {
    if (amountK <= 0) return;
    const { error: wErr } = await admin.from("wallet_transactions").insert({
      user_id: userId, type: "earn", amount: tl(amountK), description, ref_order_id: order!.id,
    });
    if (wErr) console.error(`[confirm-delivery] ${tag} wallet insert error:`, wErr);
    const { error: rpcErr } = await admin.rpc("increment_wallet", { uid: userId, amount: tl(amountK) });
    if (rpcErr) console.error(`[confirm-delivery] ${tag} increment_wallet error:`, rpcErr);
  }

  const shortId = order.id.slice(0, 8);

  // ── Yazıcı ortağı kazancı (baskı + kargo iadesi, ayrı kayıtlar: ekstrede ne için ödendiği görünsün) ──
  const { data: printJob } = await admin
    .from("print_jobs")
    .select("printer_id")
    .eq("order_id", orderId)
    .single();

  if (printJob?.printer_id) {
    await credit(printJob.printer_id, earnings.printerPrintK, `Baskı kazancı — #${shortId}`, "printer");
    await credit(printJob.printer_id, earnings.printerShippingK, `Kargo ücreti iadesi — #${shortId}`, "printer shipping");
  } else {
    console.error("[confirm-delivery] print_job / printer_id bulunamadı, order:", orderId);
  }

  // ── Tasarımcı kazançları (sipariş birden fazla model içerebilir) ──
  for (const [i, item] of (items ?? []).entries()) {
    const designerK = earnings.items[i].designerK;
    if (!item.model_id || designerK <= 0) continue;

    const { data: model } = await admin
      .from("models")
      .select("designer_id")
      .eq("id", item.model_id)
      .single();
    if (!model?.designer_id) continue;

    const qty = earnings.items[i].quantity;
    await credit(
      model.designer_id,
      designerK,
      `Satış kazancı — ${item.model_title}${qty > 1 ? ` ×${qty}` : ""} (#${shortId})`,
      "designer",
    );
  }

  return NextResponse.json({ ok: true });
}

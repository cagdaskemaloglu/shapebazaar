import { NextRequest, NextResponse } from "next/server";
import { createRequestClient } from "@/lib/supabase/requestClient";
import { createAdminClient } from "@/lib/supabase/admin";
import { calcOrderEarnings, splitPrinterEarnings } from "@shapebazaar/shared";

/**
 * Müşteri "Teslim Aldım" dediğinde çağrılır.
 * - Siparişin o kullanıcıya ait ve "shipped" olduğunu doğrular.
 * - Kazançları sunucuda hesaplar (`packages/shared/src/pricing/earnings.ts`; yazıcı: satırın baskı kısmı
 *   − komisyon − vergi payı + kargo iadesi; tasarımcı: tasarım ücreti × adet × %90) ve
 *   `payout_order_delivery()` (016) ile durum geçişi + TÜM kazançları TEK İŞLEMDE yazar:
 *   biri bile yazılamazsa hiçbiri yazılmaz, sipariş "shipped" kalır ve alıcı tekrar deneyebilir.
 * - Her kazancın `payout_key`'i tekildir → çift tıklama / eşzamanlı çağrı çift ödeme yapamaz.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const orderId = body?.orderId;
  if (typeof orderId !== "string" || !orderId) {
    return NextResponse.json({ error: "orderId gerekli" }, { status: 400 });
  }

  // Web: cookie, mobil uygulama: Authorization: Bearer <access_token>
  const { user } = await createRequestClient(req);
  if (!user) {
    return NextResponse.json({ error: "Giriş yapmanız gerekiyor" }, { status: 401 });
  }

  const admin = createAdminClient();
  const notEligible = () =>
    NextResponse.json(
      { error: "Sipariş bulunamadı veya zaten onaylanmış / henüz kargoda değil" },
      { status: 409 }
    );

  // Ön kontrol (kesin kontrol fonksiyonun içindeki koşullu UPDATE'tedir).
  const { data: order } = await admin
    .from("orders")
    .select("id, shipping_cost, buyer_id, status")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || order.buyer_id !== user.id || order.status !== "shipped") return notEligible();

  const { data: items, error: itemsErr } = await admin
    .from("order_items")
    .select("id, model_id, model_title, model_price, print_cost, item_total, quantity")
    .eq("order_id", orderId);
  if (itemsErr) {
    console.error("[confirm-delivery] order_items okunamadı:", itemsErr);
    return NextResponse.json({ error: "Kazançlar hesaplanamadı, lütfen tekrar deneyin" }, { status: 500 });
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
    p_buyer_id: user.id,
    p_credits: credits,
  });
  if (rpcErr) {
    console.error("[confirm-delivery] payout_order_delivery hatası (hiçbir şey yazılmadı):", orderId, rpcErr);
    return NextResponse.json({ error: "Onay kaydedilemedi, lütfen tekrar deneyin" }, { status: 500 });
  }
  if (!result?.delivered) return notEligible();

  return NextResponse.json({ ok: true, credited: result.credited });
}

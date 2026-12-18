import { NextRequest, NextResponse } from "next/server";
import { createRequestClient } from "@/lib/supabase/requestClient";
import { createAdminClient } from "@/lib/supabase/admin";
import { confirmOrderDelivery } from "@/lib/deliveryPayout";

/**
 * Müşteri "Teslim Aldım" dediğinde çağrılır.
 * - Siparişin o kullanıcıya ait ve "shipped" olduğunu doğrular (kesin kontrol `payout_order_delivery`
 *   içindeki koşullu UPDATE'tedir: alıcı kimliği OTURUMDAN gelir).
 * - Kazanç hesabı ve tek işlemde yazım: `lib/deliveryPayout.ts` (otomatik onay cron'u da aynısını kullanır).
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

  const { data: order } = await admin
    .from("orders")
    .select("id, shipping_cost, buyer_id, status")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || order.buyer_id !== user.id || order.status !== "shipped") return notEligible();

  const result = await confirmOrderDelivery(admin, { id: order.id, buyer_id: user.id, shipping_cost: order.shipping_cost }, "buyer");
  if (!result.ok) {
    return result.reason === "not_eligible"
      ? notEligible()
      : NextResponse.json({ error: "Onay kaydedilemedi, lütfen tekrar deneyin" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, credited: result.credited });
}

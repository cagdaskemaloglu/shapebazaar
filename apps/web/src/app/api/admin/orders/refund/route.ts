import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminGuard";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPaytrConfig, refundPaytr, orderIdToOid } from "@/lib/paytr";

/**
 * "İade bekliyor" (refund_pending) işaretli siparişi PayTR üzerinden iade eder.
 * Bu işaret şu durumlarda konur: tasarımcı hesabı silindiği için iptal edilen ödenmiş siparişler (009),
 * PayTR bildiriminde eksik tutar tahsil edilen siparişler ya da iptal edildikten sonra ödemesi gelen siparişler.
 *
 * Body: { orderId, amountTL? }  → amountTL verilmezse sipariş tutarının TAMAMI iade edilir. (Eksik tutar tahsil
 * edilen siparişlerde, PayTR'ın gerçekten tahsil ettiği tutarı admin elle girer — callback logunda kuruş cinsinden yazılı.)
 */
export async function POST(req: NextRequest) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const cfg = getPaytrConfig();
  if (!cfg) return NextResponse.json({ error: "PayTR yapılandırması eksik" }, { status: 503 });

  const body = await req.json().catch(() => ({}));
  if (typeof body?.orderId !== "string") return NextResponse.json({ error: "orderId gerekli" }, { status: 400 });

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("orders")
    .select("id, status, total_amount, refund_pending, payment_id")
    .eq("id", body.orderId)
    .maybeSingle();
  if (!order) return NextResponse.json({ error: "Sipariş bulunamadı" }, { status: 404 });
  if (!order.refund_pending) return NextResponse.json({ error: "Bu sipariş iade bekliyor durumunda değil", code: "NOT_REFUND_PENDING" }, { status: 409 });

  const amountTL = body.amountTL != null ? Math.round(Number(body.amountTL) * 100) / 100 : Number(order.total_amount);
  if (!Number.isFinite(amountTL) || amountTL <= 0 || amountTL > Number(order.total_amount) * 10) {
    return NextResponse.json({ error: "Geçersiz iade tutarı" }, { status: 400 });
  }

  const oid = order.payment_id ?? orderIdToOid(order.id);
  const result = await refundPaytr(cfg, { merchantOid: oid, amountTL, referenceNo: `rf${oid.slice(0, 24)}` });
  if (!result.ok) {
    console.error("[admin/orders/refund] PayTR iade hatası:", order.id, result);
    return NextResponse.json({ error: result.message, code: "PAYTR_REFUND_FAILED", errNo: result.errNo }, { status: 502 });
  }

  const { error } = await admin.from("orders").update({ refund_pending: false, status: "refunded" }).eq("id", order.id);
  if (error) {
    // İade PayTR'da yapıldı ama kayıt güncellenemedi → admin'in bilmesi gerekir (tekrar iade denemesin)
    console.error("[admin/orders/refund] İADE YAPILDI ama sipariş güncellenemedi:", order.id, error);
    return NextResponse.json({ ok: true, warning: "İade yapıldı ancak sipariş durumu güncellenemedi; veritabanında elle 'refunded' yapın.", orderId: order.id });
  }
  return NextResponse.json({ ok: true, orderId: order.id, refundedTL: amountTL });
}

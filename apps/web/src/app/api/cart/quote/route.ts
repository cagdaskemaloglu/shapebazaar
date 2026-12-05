import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { quoteCart } from "@/lib/planning";

/**
 * Sepet teklifi (ödeme adımı): standart ya da teslim tarihli sipariş için sunucunun hesapladığı tutarlar.
 * Ödeme başlatma (`payment/init`) aynı `quoteCart`'ı çağırır; istemci buradaki `grandTotal`'ı gönderir.
 * Herkese açık (yalnız okuma); yazıcı kimlikleri dönmez.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const days = body?.deliveryDays == null ? null : Number(body.deliveryDays);
  const city = typeof body?.city === "string" && body.city.length <= 80 ? body.city : null;

  const q = await quoteCart(createAdminClient(), body?.items, days, city);
  const totals = (p: NonNullable<typeof q.priced>) => ({
    items: p.items.map((i) => ({ modelId: i.modelId, quantity: i.quantity, unitTotal: i.unitTotal, itemTotal: i.itemTotal })),
    subtotal: p.subtotal, shipping: p.shipping, grandTotal: p.grandTotal,
  });

  if (!q.ok) {
    return NextResponse.json(
      { ok: false, code: q.code, error: q.message, earliestDeliveryDays: q.earliestDeliveryDays ?? null, lineIndex: q.lineIndex ?? null,
        ...(q.priced ? { standard: totals(q.priced) } : {}) },
      { status: q.status },
    );
  }
  return NextResponse.json({
    ok: true, deliveryDays: q.deliveryDays, rushRate: q.rushRate, parcels: q.parcels, ...totals(q.priced),
  });
}

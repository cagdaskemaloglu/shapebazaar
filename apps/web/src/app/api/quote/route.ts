import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  planOrder, normalizeQuantity, resolveWeightGrams, priceLine, calcPrintCost,
  FILAMENT_PRICE_PER_KG, SCALE_FACTOR, INFILL_FACTOR, MIN_DELIVERY_DAYS, MAX_PLANNING_DAYS,
} from "@shapebazaar/shared";
import { loadPrinterCapacities, normalizeMaterial } from "@/lib/planning";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * TESLİM SÜRESİ KONTROLÜ / TEKLİF (toplu sipariş).
 * "Bu modelden N adet, D günde, şu şehre teslim edilebilir mi?" — onaylı yazıcı ortaklarının aktif makineleri
 * ve mevcut yükleriyle `planOrder` çalıştırılır. Herkese açık (giriş gerekmez); yazıcı kimliği/şehri DÖNMEZ,
 * yalnızca özet (yazıcı/koli sayısı, plaka) ve fiyat. Fiyat sepetteki ile aynı fonksiyondan (`priceLine`);
 * acil teslim farkı burada gösterilmez; sepette teslim süresi seçilince `/api/cart/quote` ile hesaplanır.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const { modelId, material: rawMaterial, scale, infill, city } = body ?? {};
  const quantity = normalizeQuantity(body?.quantity);
  const deliveryDays = Number(body?.deliveryDays);

  if (typeof modelId !== "string" || !UUID_RE.test(modelId)) return NextResponse.json({ error: "INVALID_MODEL" }, { status: 400 });
  const material = typeof rawMaterial === "string" ? normalizeMaterial(rawMaterial) : rawMaterial;
  if (typeof material !== "string" || typeof scale !== "string" || typeof infill !== "string" ||
      !has(FILAMENT_PRICE_PER_KG, material) || !has(SCALE_FACTOR, scale) || !has(INFILL_FACTOR, infill)) {
    return NextResponse.json({ error: "INVALID_OPTION" }, { status: 400 });
  }
  if (quantity === null) return NextResponse.json({ error: "INVALID_QUANTITY" }, { status: 400 });
  if (!Number.isInteger(deliveryDays) || deliveryDays < 1 || deliveryDays > MAX_PLANNING_DAYS) {
    return NextResponse.json({ error: "INVALID_DAYS" }, { status: 400 });
  }
  if (city != null && (typeof city !== "string" || city.length > 80)) return NextResponse.json({ error: "INVALID_CITY" }, { status: 400 });

  const admin = createAdminClient();
  const { data: model } = await admin
    .from("models")
    .select("id, base_price, is_free, weight_grams, is_published, bbox_x_mm, bbox_y_mm, bbox_z_mm, geometry_status")
    .eq("id", modelId)
    .single();
  if (!model || !model.is_published) return NextResponse.json({ error: "MODEL_UNAVAILABLE" }, { status: 404 });

  const basePrice = Number(model.base_price ?? 0);
  const designPrice = model.is_free ? 0 : basePrice > 0 ? basePrice : 0;
  const weight = resolveWeightGrams(model.weight_grams);
  const sf = SCALE_FACTOR[scale], inf = INFILL_FACTOR[infill];
  const line = priceLine(designPrice, calcPrintCost(material, weight, sf, inf), quantity);
  const price = { unitTotal: line.unitTotalK / 100, lineTotal: line.lineTotalK / 100, discountRate: line.discountRate };

  if (model.geometry_status !== "ok" || !(Number(model.bbox_x_mm) > 0)) {
    // Ölçü bilinmeden tablaya yerleşim hesaplanamaz → fiyat döner, plan dönmez
    return NextResponse.json({ ok: false, reason: "GEOMETRY_MISSING", price });
  }

  const capacities = await loadPrinterCapacities(admin);

  const plan = planOrder({
    part: {
      x: Number(model.bbox_x_mm) * sf, y: Number(model.bbox_y_mm) * sf, z: Number(model.bbox_z_mm) * sf,
      grams: weight * sf * inf, material,
    },
    quantity,
    deliveryDays,
    buyerCity: typeof city === "string" ? city : null,
    printers: capacities,
  });

  if (!plan.ok) {
    return NextResponse.json({ ok: false, reason: plan.reason, earliestDeliveryDays: plan.earliestDeliveryDays, minDays: MIN_DELIVERY_DAYS, price });
  }
  return NextResponse.json({
    ok: true,
    deliveryDays,
    printers: plan.batches.length,
    parcels: plan.parcels,
    plates: plan.totalPlates,
    price,
  });
}

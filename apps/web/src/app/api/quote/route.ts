import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  planOrder, normalizeQuantity, resolveWeightGrams, priceLine, calcPrintCost,
  FILAMENT_PRICE_PER_KG, SCALE_FACTOR, INFILL_FACTOR, MIN_DELIVERY_DAYS, MAX_PLANNING_DAYS,
  type PrinterCapacity,
} from "@shapebazaar/shared";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
/** Aktif (claimed/printing) her işin makine başına kapladığı varsayılan süre — kaba yük tahmini */
const BUSY_HOURS_PER_ACTIVE_JOB = 8;

/**
 * TESLİM SÜRESİ KONTROLÜ / TEKLİF (toplu sipariş).
 * "Bu modelden N adet, D günde, şu şehre teslim edilebilir mi?" — onaylı yazıcı ortaklarının aktif makineleri
 * ve mevcut yükleriyle `planOrder` çalıştırılır. Herkese açık (giriş gerekmez); yazıcı kimliği/şehri DÖNMEZ,
 * yalnızca özet (yazıcı/koli sayısı, plaka) ve fiyat. Fiyat sepetteki ile aynı fonksiyondan (`priceLine`);
 * acil teslim farkı sipariş akışına teslim tarihi eklendiğinde uygulanacak (henüz tahsil edilmiyor).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const { modelId, material: rawMaterial, scale, infill, city } = body ?? {};
  const quantity = normalizeQuantity(body?.quantity);
  const deliveryDays = Number(body?.deliveryDays);

  if (typeof modelId !== "string" || !UUID_RE.test(modelId)) return NextResponse.json({ error: "INVALID_MODEL" }, { status: 400 });
  const material = rawMaterial === "Resin" ? "Reçine" : rawMaterial; // web eski adı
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

  // Onaylı yazıcılar + aktif makineleri + kaba yük
  const { data: printers } = await admin
    .from("profiles")
    .select("id, city")
    .eq("role", "printer_partner")
    .eq("is_partner_approved", true);
  const ids = (printers ?? []).map((p) => p.id);
  const [{ data: machines }, { data: activeJobs }] = ids.length
    ? await Promise.all([
        admin.from("printer_machines")
          .select("printer_id, bed_x_mm, bed_y_mm, bed_z_mm, machine_count, materials, daily_hours, throughput_g_per_hour")
          .eq("is_active", true).in("printer_id", ids),
        admin.from("print_jobs").select("printer_id").in("status", ["claimed", "printing"]).in("printer_id", ids),
      ])
    : [{ data: [] }, { data: [] }];

  const jobsBy = new Map<string, number>();
  for (const j of activeJobs ?? []) jobsBy.set(j.printer_id, (jobsBy.get(j.printer_id) ?? 0) + 1);

  const capacities: PrinterCapacity[] = (printers ?? []).map((p) => {
    const ms = (machines ?? []).filter((m) => m.printer_id === p.id);
    const total = ms.reduce((s, m) => s + Number(m.machine_count), 0);
    return {
      printerId: p.id,
      city: p.city,
      machines: ms.map((m) => ({
        bedX: Number(m.bed_x_mm), bedY: Number(m.bed_y_mm), bedZ: Number(m.bed_z_mm), count: Number(m.machine_count),
        materials: m.materials, throughputGPerHour: m.throughput_g_per_hour ? Number(m.throughput_g_per_hour) : undefined,
      })),
      dailyHours: ms.length ? Math.max(...ms.map((m) => Number(m.daily_hours))) : undefined,
      busyHoursPerMachine: total ? ((jobsBy.get(p.id) ?? 0) * BUSY_HOURS_PER_ACTIVE_JOB) / total : 0,
    };
  }).filter((c) => c.machines.length > 0);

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

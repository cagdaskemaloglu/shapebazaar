import {
  collectModelIds, priceCart, planCart, printerCapacityFor, rushSurchargeRate, resolveWeightGrams,
  SCALE_FACTOR, INFILL_FACTOR, MIN_DELIVERY_DAYS, MAX_PLANNING_DAYS,
  type ModelPricingRow, type PrinterCapacity, type CartPricingResult, type PartSpec, type Batch,
} from "@shapebazaar/shared";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

/** Aktif (claimed/printing) her işin makine başına kapladığı varsayılan süre — kaba yük tahmini */
export const BUSY_HOURS_PER_ACTIVE_JOB = 8;
/** Yazıcının partiyi kabul etmek için süresi */
export const OFFER_TTL_HOURS = 2;

/** Arayüzdeki "Resin" ile makinelerdeki "Reçine" aynı malzeme */
export const normalizeMaterial = (m: string) => (m === "Resin" ? "Reçine" : m);

/** Onaylı yazıcı ortaklarının aktif makineleri + kaba mevcut yük (service-role). `exclude` = bu yazıcılar hariç. */
export async function loadPrinterCapacities(admin: Admin, exclude: string[] = []): Promise<PrinterCapacity[]> {
  const { data: printers } = await admin
    .from("profiles")
    .select("id, city")
    .eq("role", "printer_partner")
    .eq("is_partner_approved", true);
  const list = (printers ?? []).filter((p) => !exclude.includes(p.id));
  const ids = list.map((p) => p.id);
  if (ids.length === 0) return [];

  const [{ data: machines }, { data: activeJobs }] = await Promise.all([
    admin.from("printer_machines")
      .select("printer_id, bed_x_mm, bed_y_mm, bed_z_mm, machine_count, materials, daily_hours, throughput_g_per_hour")
      .eq("is_active", true).in("printer_id", ids),
    admin.from("print_jobs").select("printer_id").in("status", ["claimed", "printing"]).in("printer_id", ids),
  ]);

  const jobsBy = new Map<string, number>();
  for (const j of activeJobs ?? []) if (j.printer_id) jobsBy.set(j.printer_id, (jobsBy.get(j.printer_id) ?? 0) + 1);

  return list.map((p): PrinterCapacity => {
    const ms = (machines ?? []).filter((m) => m.printer_id === p.id);
    const total = ms.reduce((s, m) => s + Number(m.machine_count), 0);
    return {
      printerId: p.id,
      city: p.city,
      machines: ms.map((m) => ({
        bedX: Number(m.bed_x_mm), bedY: Number(m.bed_y_mm), bedZ: Number(m.bed_z_mm), count: Number(m.machine_count),
        materials: m.materials ?? [], throughputGPerHour: m.throughput_g_per_hour ? Number(m.throughput_g_per_hour) : undefined,
      })),
      dailyHours: ms.length ? Math.max(...ms.map((m) => Number(m.daily_hours))) : undefined,
      busyHoursPerMachine: total ? ((jobsBy.get(p.id) ?? 0) * BUSY_HOURS_PER_ACTIVE_JOB) / total : 0,
    };
  }).filter((c) => c.machines.length > 0);
}

export interface GeometryRow {
  id: string;
  weight_grams: number | string | null;
  bbox_x_mm: number | string | null;
  bbox_y_mm: number | string | null;
  bbox_z_mm: number | string | null;
  geometry_status: string | null;
}

/** Sepet satırının planlayıcıdaki parçası (ölçek ve dolgu, fiyat motoruyla aynı kuralla uygulanır). Geometri yoksa null. */
export function lineToPart(model: GeometryRow, material: string, scale: string, infill: string): PartSpec | null {
  if (model.geometry_status !== "ok" || !(Number(model.bbox_x_mm) > 0)) return null;
  const sf = SCALE_FACTOR[scale] ?? 1, inf = INFILL_FACTOR[infill] ?? 1;
  return {
    x: Number(model.bbox_x_mm) * sf, y: Number(model.bbox_y_mm) * sf, z: Number(model.bbox_z_mm) * sf,
    grams: resolveWeightGrams(model.weight_grams) * sf * inf,
    material: normalizeMaterial(material),
  };
}

export type CartQuote =
  | { ok: true; priced: Extract<CartPricingResult, { ok: true }>; deliveryDays: number | null; rushRate: number; parcels: number;
      batches: (Batch & { lineIndex: number })[] }
  | { ok: false; status: number; code: string; message: string; earliestDeliveryDays?: number | null; lineIndex?: number;
      priced?: Extract<CartPricingResult, { ok: true }> };

/**
 * SEPET TEKLİFİ — sunucunun tek doğruluk kaynağı (sepet ekranı `/api/cart/quote` ve `payment/init` aynısını çağırır).
 *  - `deliveryDays = null`: standart sipariş (bugünkü akış: tek iş, havuz, tek kargo).
 *  - `deliveryDays = N`: teslim tarihli sipariş. Tüm sepet yazıcı kapasitesine göre planlanır; olmuyorsa en erken gün
 *    döner. Fiyata acil teslim farkı eklenir, kargo = sabit ücret × koli (farklı yazıcı) sayısı.
 */
export async function quoteCart(admin: Admin, rawItems: unknown, deliveryDays: number | null, city: string | null): Promise<CartQuote> {
  const modelIds = collectModelIds(rawItems);
  if (!modelIds) return { ok: false, status: 400, code: "INVALID_ITEM", message: "Sepet geçersiz" };

  const { data: rows, error } = await admin
    .from("models")
    .select("id, title, base_price, is_free, weight_grams, is_published, bbox_x_mm, bbox_y_mm, bbox_z_mm, geometry_status")
    .in("id", modelIds);
  if (error) {
    console.error("[quoteCart] model okunamadı:", error);
    return { ok: false, status: 500, code: "SERVER_ERROR", message: "Fiyat hesaplanamadı" };
  }
  const models = new Map((rows ?? []).map((m) => [m.id, m]));
  const pricingMap = new Map((rows ?? []).map((m) => [m.id, m as ModelPricingRow]));

  const base = priceCart(rawItems, pricingMap);
  if (!base.ok) return { ok: false, status: 400, code: base.code, message: base.message };
  if (deliveryDays === null) return { ok: true, priced: base, deliveryDays: null, rushRate: 0, parcels: 1, batches: [] };

  if (!Number.isInteger(deliveryDays) || deliveryDays < MIN_DELIVERY_DAYS || deliveryDays > MAX_PLANNING_DAYS) {
    return { ok: false, status: 400, code: "INVALID_DAYS", message: `Teslim süresi ${MIN_DELIVERY_DAYS}–${MAX_PLANNING_DAYS} gün olmalı`, earliestDeliveryDays: MIN_DELIVERY_DAYS, priced: base };
  }

  const lines = [];
  for (const [i, it] of base.items.entries()) {
    const part = lineToPart(models.get(it.modelId) as GeometryRow, it.material, it.scale, it.infill);
    if (!part) return { ok: false, status: 409, code: "GEOMETRY_MISSING", message: "Sepetteki bir modelin ölçüleri henüz hesaplanmadı; teslim tarihli sipariş verilemiyor", lineIndex: i, priced: base };
    lines.push({ part, quantity: it.quantity });
  }

  const plan = planCart({ lines, deliveryDays, buyerCity: city, printers: await loadPrinterCapacities(admin) });
  if (!plan.ok) {
    return {
      ok: false, status: 409, code: plan.reason === "NO_ELIGIBLE_PRINTER" ? "NO_ELIGIBLE_PRINTER" : "DELIVERY_NOT_FEASIBLE",
      message: plan.earliestDeliveryDays ? `Bu sürede yetişmiyor. En erken teslim: ${plan.earliestDeliveryDays} gün` : "Şu an bu sepet için uygun yazıcı kapasitesi yok",
      earliestDeliveryDays: plan.earliestDeliveryDays, lineIndex: plan.lineIndex, priced: base,
    };
  }

  const rushRate = rushSurchargeRate(deliveryDays);
  const priced = priceCart(rawItems, pricingMap, { rushRate, parcels: plan.parcels });
  if (!priced.ok) return { ok: false, status: 400, code: priced.code, message: priced.message };
  return { ok: true, priced, deliveryDays, rushRate, parcels: plan.parcels, batches: plan.batches };
}

/**
 * Teklifi reddedilen / süresi dolan partiye yeni yazıcı bulur: partinin TAMAMINI kalan süre içinde (en az 1 üretim
 * günü + kargo) tek başına basabilecek, daha önce reddetmemiş bir yazıcı; kargosu kısa olan önce. Yoksa null
 * (çağıran işi bölgesel havuza düşürür).
 */
export async function findReplacementPrinter(admin: Admin, args: {
  part: PartSpec; quantity: number; daysLeft: number; buyerCity: string | null; exclude: string[];
}): Promise<{ printerId: string; shipByDay: number; plates: number } | null> {
  const printers = await loadPrinterCapacities(admin, args.exclude);
  const best = printers
    .map((p) => printerCapacityFor(p, args.part, args.daysLeft, args.buyerCity))
    .filter((c) => c.productionDays >= 1 && c.units >= args.quantity)
    .sort((a, b) => a.shippingDays - b.shippingDays || b.reliability - a.reliability)[0];
  return best ? { printerId: best.printerId, shipByDay: best.productionDays, plates: Math.ceil(args.quantity / best.unitsPerPlate) } : null;
}

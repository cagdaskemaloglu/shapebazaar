/**
 * ÜRETİM PLANLAMA MOTORU (toplu sipariş)
 * ─────────────────────────────────────────────────────────────
 * "N adet, D günde teslim" isteğini yazıcı ortaklarının makine kapasitesine göre değerlendirir:
 *   1) tablaya kaç adet sığar          → `unitsPerPlate`
 *   2) bir plaka kaç saat sürer         → `plateHours`
 *   3) üretim penceresi                 → teslim günü − kargo günü (en az 1 üretim günü)
 *   4) her yazıcının pencere içindeki kapasitesi (tam plakalar)
 *   5) siparişi mümkün olan EN AZ yazıcıya böl (koli/kargo sayısı ↓), olmuyorsa en erken mümkün teslimi bul
 * Saf fonksiyonlar — veritabanı/ağ yok; birim testle doğrulanır. Sabitleri değiştirmek için bu dosyayı düzenleyin.
 * Bilinçli basitleştirmeler: plaka süresi gram/saat verimiyle tahmin edilir (dilimleyici değil); parçalar
 * yalnız Z ekseni etrafında 90° döndürülerek ızgara yerleşimle dizilir; pencereye dolu plaka sığmıyorsa kalan süreye
 * sığan kadar parçalık kısmi plaka sayılır. Parti plaka sayısı en büyük tablaya göre tahmindir.
 */

/** En kısa teslim süresi (gün): 1 üretim günü + 2 kargo günü */
export const MIN_DELIVERY_DAYS = 3;
/** Kargo süresi (gün) — yazıcı ile alıcı aynı şehirde */
export const SHIPPING_DAYS_SAME_CITY = 1;
/** Kargo süresi (gün) — farklı şehir (varsayılan) */
export const SHIPPING_DAYS_DEFAULT = 2;
/** Tablada parçalar arası ve kenar boşluğu (mm) */
export const PLATE_SPACING_MM = 5;
/** Varsayılan baskı verimi (gram/saat, makine başına; 0,4 mm nozul FDM için temkinli) */
export const DEFAULT_THROUGHPUT_G_PER_HOUR = 12;
/** Plaka başına hazırlık/soğuma/söküm süresi (saat) */
export const PLATE_SETUP_HOURS = 0.5;
/** Varsayılan günlük çalışma saati (makine başına) */
export const DEFAULT_DAILY_HOURS = 16;
/** "En erken teslim" aramasının üst sınırı (gün) */
export const MAX_PLANNING_DAYS = 60;

/** Acil teslim farkı (yalnız baskı ücretine): teslim süresi kısaldıkça artar. Büyükten küçüğe değil, gün eşiğine göre. */
export const RUSH_SURCHARGE_TIERS: readonly { maxDays: number; rate: number }[] = [
  { maxDays: 3, rate: 0.25 },
  { maxDays: 5, rate: 0.10 },
];

export function rushSurchargeRate(deliveryDays: number): number {
  for (const tier of RUSH_SURCHARGE_TIERS) if (deliveryDays <= tier.maxDays) return tier.rate;
  return 0;
}

export interface PartSpec {
  /** ölçeklenmiş sınır kutusu (mm) */
  x: number; y: number; z: number;
  /** adet başına filament (g) — ölçek/dolgu uygulanmış */
  grams: number;
  material: string;
}

export interface Machine {
  bedX: number; bedY: number; bedZ: number; // mm
  /** bu tipten kaç makine */
  count: number;
  materials: string[];
  /** gram/saat; yoksa DEFAULT_THROUGHPUT_G_PER_HOUR */
  throughputGPerHour?: number;
}

export interface PrinterCapacity {
  printerId: string;
  city?: string | null;
  machines: Machine[];
  /** makine başına günlük çalışma saati */
  dailyHours?: number;
  /** pencere içinde başka işlere ayrılmış saat (makine başına ortalama) */
  busyHoursPerMachine?: number;
  /** 0..1; eşit kapasitede güvenilir olan önce */
  reliability?: number;
}

/** Tablaya sığan adet (Z ekseninde 90° döndürme denenir). Parça tablaya hiç sığmıyorsa 0. */
export function unitsPerPlate(part: Pick<PartSpec, "x" | "y" | "z">, m: Pick<Machine, "bedX" | "bedY" | "bedZ">, spacing = PLATE_SPACING_MM): number {
  if (!(part.x > 0 && part.y > 0 && part.z > 0)) return 0;
  if (part.z > m.bedZ) return 0;
  const fit = (a: number, b: number) =>
    Math.floor((m.bedX - spacing) / (a + spacing)) * Math.floor((m.bedY - spacing) / (b + spacing));
  // Tek parça kenar boşluğu olmadan sığıyorsa en az 1
  const single = (part.x <= m.bedX && part.y <= m.bedY) || (part.y <= m.bedX && part.x <= m.bedY) ? 1 : 0;
  return Math.max(fit(part.x, part.y), fit(part.y, part.x), single);
}

/** Bir plakanın süresi (saat) */
export function plateHours(units: number, gramsPerUnit: number, throughputGPerHour = DEFAULT_THROUGHPUT_G_PER_HOUR): number {
  return (units * gramsPerUnit) / throughputGPerHour + PLATE_SETUP_HOURS;
}

export function shippingDaysBetween(printerCity?: string | null, buyerCity?: string | null): number {
  const norm = (c?: string | null) => (c ?? "").trim().toLocaleLowerCase("tr-TR");
  return norm(printerCity) && norm(printerCity) === norm(buyerCity) ? SHIPPING_DAYS_SAME_CITY : SHIPPING_DAYS_DEFAULT;
}

export interface PrinterWindowCapacity {
  printerId: string;
  shippingDays: number;
  productionDays: number;
  /** pencere içinde basabileceği adet */
  units: number;
  /** en büyük tablaya sığan adet (parti plaka hesabı için) */
  unitsPerPlate: number;
  plateHours: number;
  reliability: number;
}

/** Yazıcının, verilen teslim süresi içinde bu parçadan basabileceği adet. */
export function printerCapacityFor(p: PrinterCapacity, part: PartSpec, deliveryDays: number, buyerCity?: string | null): PrinterWindowCapacity {
  const shippingDays = shippingDaysBetween(p.city, buyerCity);
  const productionDays = Math.max(0, deliveryDays - shippingDays);
  const hoursPerMachine = Math.max(0, productionDays * (p.dailyHours ?? DEFAULT_DAILY_HOURS) - (p.busyHoursPerMachine ?? 0));

  let units = 0;
  let bestPerPlate = 0;
  let bestPlateHours = 0;
  for (const m of p.machines) {
    if (!(m.count > 0) || !m.materials.includes(part.material)) continue;
    const perPlate = unitsPerPlate(part, m);
    if (perPlate === 0) continue;
    const thr = m.throughputGPerHour ?? DEFAULT_THROUGHPUT_G_PER_HOUR;
    const hours = plateHours(perPlate, part.grams, thr);
    // Önce dolu plakalar; kalan süreye sığan kadar parçayla bir kısmi plaka (uzun plakalar 1 günlük pencereye sığmayabilir)
    const fullPlates = Math.floor(hoursPerMachine / hours);
    const restHours = hoursPerMachine - fullPlates * hours;
    const partial = restHours > PLATE_SETUP_HOURS
      ? Math.min(perPlate - 1, Math.floor(((restHours - PLATE_SETUP_HOURS) * thr) / part.grams))
      : 0;
    units += (fullPlates * perPlate + Math.max(0, partial)) * m.count;
    if (perPlate > bestPerPlate) { bestPerPlate = perPlate; bestPlateHours = hours; }
  }
  return { printerId: p.printerId, shippingDays, productionDays, units, unitsPerPlate: bestPerPlate, plateHours: bestPlateHours, reliability: p.reliability ?? 0.5 };
}

export interface Batch {
  printerId: string;
  quantity: number;
  plates: number;
  /** yazıcının en geç kargoya vermesi gereken gün (sipariş gününden itibaren) */
  shipByDay: number;
  shippingDays: number;
  /** partinin makine-saat tahmini (plaka × plaka süresi) — sepetteki sonraki satırların planında yük olarak sayılır */
  machineHours: number;
}

export type PlanFailure = "DEADLINE_TOO_SHORT" | "NO_ELIGIBLE_PRINTER" | "INSUFFICIENT_CAPACITY";

export type PlanResult =
  | { ok: true; deliveryDays: number; batches: Batch[]; parcels: number; totalPlates: number }
  | { ok: false; reason: PlanFailure; deliveryDays: number; capacity: number; earliestDeliveryDays: number | null };

/**
 * Siparişi yazıcılara böler. Öncelik: (1) en az yazıcı → büyük kapasite önce, (2) eşitlikte kısa kargo,
 * (3) eşitlikte güvenilirlik. Tek yazıcı yetiyorsa, yetenler arasından kargosu en kısa / en güvenilir olan seçilir.
 */
export function planOrder(input: {
  part: PartSpec;
  quantity: number;
  deliveryDays: number;
  buyerCity?: string | null;
  printers: PrinterCapacity[];
}): PlanResult {
  const attempt = (days: number) => {
    const caps = input.printers
      .map((p) => printerCapacityFor(p, input.part, days, input.buyerCity))
      .filter((c) => c.productionDays >= 1 && c.units > 0)
      .sort((a, b) => b.units - a.units || a.shippingDays - b.shippingDays || b.reliability - a.reliability);
    const capacity = caps.reduce((s, c) => s + c.units, 0);
    return { caps, capacity };
  };

  const fail = (reason: PlanFailure, capacity: number): PlanResult => {
    let earliest: number | null = null;
    for (let d = Math.max(input.deliveryDays + 1, MIN_DELIVERY_DAYS); d <= MAX_PLANNING_DAYS; d++) {
      if (attempt(d).capacity >= input.quantity) { earliest = d; break; }
    }
    return { ok: false, reason, deliveryDays: input.deliveryDays, capacity, earliestDeliveryDays: earliest };
  };

  if (!(Number.isInteger(input.quantity) && input.quantity > 0)) {
    return { ok: false, reason: "INSUFFICIENT_CAPACITY", deliveryDays: input.deliveryDays, capacity: 0, earliestDeliveryDays: null };
  }
  if (input.deliveryDays < MIN_DELIVERY_DAYS) return fail("DEADLINE_TOO_SHORT", 0);

  const { caps, capacity } = attempt(input.deliveryDays);
  if (caps.length === 0) {
    // Hiçbir süreyle de uygun yazıcı çıkmıyorsa (malzeme yok, parça hiçbir tablaya sığmıyor) earliest = null olur
    return fail("NO_ELIGIBLE_PRINTER", 0);
  }
  if (capacity < input.quantity) return fail("INSUFFICIENT_CAPACITY", capacity);

  // Tek yazıcı yetiyorsa: yetenler arasından en kısa kargolu / en güvenilir olanı seç (en büyük kapasite şart değil)
  const single = caps
    .filter((c) => c.units >= input.quantity)
    .sort((a, b) => a.shippingDays - b.shippingDays || b.reliability - a.reliability)[0];
  const chosen = single ? [single] : caps;

  const batches: Batch[] = [];
  let remaining = input.quantity;
  for (const c of chosen) {
    if (remaining <= 0) break;
    const qty = Math.min(remaining, c.units);
    remaining -= qty;
    batches.push({
      printerId: c.printerId,
      quantity: qty,
      plates: Math.ceil(qty / c.unitsPerPlate),
      shipByDay: c.productionDays,
      shippingDays: c.shippingDays,
      machineHours: Math.ceil(qty / c.unitsPerPlate) * c.plateHours,
    });
  }
  return {
    ok: true,
    deliveryDays: input.deliveryDays,
    batches,
    parcels: batches.length,
    totalPlates: batches.reduce((s, b) => s + b.plates, 0),
  };
}

/* ── Çok kalemli sepet ─────────────────────────────────────── */

export interface CartLinePart { part: PartSpec; quantity: number }

export type CartPlanResult =
  | { ok: true; deliveryDays: number; batches: (Batch & { lineIndex: number })[]; parcels: number }
  | { ok: false; reason: PlanFailure; deliveryDays: number; lineIndex: number; earliestDeliveryDays: number | null };

function planCartAt(lines: CartLinePart[], deliveryDays: number, buyerCity: string | null | undefined, printers: PrinterCapacity[]) {
  // Satırlar sırayla planlanır; bir satıra ayrılan makine-saat, sonraki satırlar için o yazıcının yükü sayılır
  const busy = new Map(printers.map((p) => [p.printerId, p.busyHoursPerMachine ?? 0]));
  const machinesOf = new Map(printers.map((p) => [p.printerId, Math.max(1, p.machines.reduce((s, m) => s + (m.count > 0 ? m.count : 0), 0))]));
  const batches: (Batch & { lineIndex: number })[] = [];
  for (const [lineIndex, line] of lines.entries()) {
    const r = planOrder({
      part: line.part, quantity: line.quantity, deliveryDays, buyerCity,
      printers: printers.map((p) => ({ ...p, busyHoursPerMachine: busy.get(p.printerId) })),
    });
    if (!r.ok) return { ok: false as const, reason: r.reason, lineIndex };
    for (const b of r.batches) {
      batches.push({ ...b, lineIndex });
      busy.set(b.printerId, (busy.get(b.printerId) ?? 0) + b.machineHours / (machinesOf.get(b.printerId) ?? 1));
    }
  }
  return { ok: true as const, batches };
}

/**
 * Sepetin tamamını aynı teslim süresiyle planlar. Koli sayısı = farklı yazıcı sayısı (aynı yazıcı birden çok
 * satırı tek kolide gönderir). Olmuyorsa, tüm sepet için en erken mümkün teslim günü aranır.
 */
export function planCart(input: {
  lines: CartLinePart[];
  deliveryDays: number;
  buyerCity?: string | null;
  printers: PrinterCapacity[];
}): CartPlanResult {
  const r = planCartAt(input.lines, input.deliveryDays, input.buyerCity, input.printers);
  if (r.ok) {
    return { ok: true, deliveryDays: input.deliveryDays, batches: r.batches, parcels: new Set(r.batches.map((b) => b.printerId)).size };
  }
  let earliest: number | null = null;
  if (r.reason !== "NO_ELIGIBLE_PRINTER") {
    for (let d = Math.max(input.deliveryDays + 1, MIN_DELIVERY_DAYS); d <= MAX_PLANNING_DAYS; d++) {
      if (planCartAt(input.lines, d, input.buyerCity, input.printers).ok) { earliest = d; break; }
    }
  }
  return { ok: false, reason: r.reason, deliveryDays: input.deliveryDays, lineIndex: r.lineIndex, earliestDeliveryDays: earliest };
}

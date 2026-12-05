/**
 * MODEL GEOMETRİSİ — dosyadan sınır kutusu, hacim ve tahmini ağırlık
 * ─────────────────────────────────────────────────────────────
 * Toplu sipariş planlaması (tablaya kaç adet sığar, plaka kaç saat sürer) ve fiyat için gerekir.
 * Eskiden ağırlık/ölçü tasarımcının ELLE ve isteğe bağlı girdiği değerlerdi (altın kural 1: istemciye güvenme).
 * Sunucu dosyayı depodan kendisi indirir ve burada hesaplar (`/api/models/geometry`).
 *
 * Saf fonksiyonlar (DOM/three.js yok) → Node'da ve testte çalışır. 3MF'in zip açması çağıranın işi:
 * `parse3mfModelXml` yalnızca `3D/3dmodel.model` XML metnini alır.
 * Birim: mm (STL/OBJ geleneği; 3MF `unit` özniteliği dönüştürülür).
 */

/** Üçgen köşeleri: [x0,y0,z0, x1,y1,z1, x2,y2,z2, ...] — her 9 sayı bir üçgen */
export type TriangleSoup = Float64Array | number[];

export interface MeshStats {
  triangles: number;
  /** sınır kutusu (mm), yönlendirme uygulanmış */
  x: number; y: number; z: number;
  /** kapalı yüzeyin hacmi (cm³); delikli/kapalı olmayan ağda yaklaşık */
  volumeCm3: number;
}

/** Yoğunluk (g/cm³) — malzemeye göre; bilinmeyen PLA sayılır */
export const MATERIAL_DENSITY_G_CM3: Record<string, number> = {
  PLA: 1.24, PETG: 1.27, ABS: 1.04, TPU: 1.21, Resin: 1.15, "Reçine": 1.15,
};

/**
 * Standart (%25 dolgu) FDM baskıda parçanın, aynı hacimdeki dolu parçaya göre ağırlık oranı (duvar + üst/alt
 * kabuk + dolgu). Küçük/orta parçalar için tipik değer; tahmindir. `weight_grams` = bu ayardaki ağırlık
 * (fiyat motorundaki dolgu çarpanları %25'i 1,00 kabul eder).
 */
export const STANDARD_PRINT_FILL_RATIO = 0.45;

export function estimateWeightGrams(volumeCm3: number, material = "PLA"): number {
  const density = MATERIAL_DENSITY_G_CM3[material] ?? MATERIAL_DENSITY_G_CM3.PLA;
  return Math.max(1, Math.round(volumeCm3 * density * STANDARD_PRINT_FILL_RATIO));
}

/* ── Ayrıştırıcılar ─────────────────────────────────────────── */

export class MeshParseError extends Error {}

const MAX_TRIANGLES = 5_000_000;

/** STL: ikili ya da ASCII (otomatik algılar) */
export function parseStl(buf: ArrayBuffer | Uint8Array): Float64Array {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (bytes.byteLength >= 84) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const n = dv.getUint32(80, true);
    // İkili STL'nin boyutu kesin: 84 + 50·n. ("solid" ile başlayan ikili dosyalar da vardır → boyuta bakılır.)
    if (84 + n * 50 === bytes.byteLength) {
      if (n > MAX_TRIANGLES) throw new MeshParseError("TOO_MANY_TRIANGLES");
      const out = new Float64Array(n * 9);
      for (let i = 0; i < n; i++) {
        const base = 84 + i * 50 + 12; // normal (12 bayt) atlanır
        for (let k = 0; k < 9; k++) out[i * 9 + k] = dv.getFloat32(base + k * 4, true);
      }
      return out;
    }
  }
  const text = new TextDecoder().decode(bytes);
  const nums: number[] = [];
  const re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;
  for (let m; (m = re.exec(text)); ) {
    nums.push(+m[1], +m[2], +m[3]);
    if (nums.length > MAX_TRIANGLES * 9) throw new MeshParseError("TOO_MANY_TRIANGLES");
  }
  if (nums.length === 0 || nums.length % 9 !== 0) throw new MeshParseError("INVALID_STL");
  return Float64Array.from(nums);
}

/** OBJ: `v` ve `f` satırları; çokgen yüzler yelpaze ile üçgenlenir, negatif (göreli) indisler desteklenir */
export function parseObj(text: string): Float64Array {
  const verts: number[] = [];
  const out: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("v ")) {
      const p = line.split(/\s+/);
      verts.push(+p[1], +p[2], +p[3]);
    } else if (line.startsWith("f ")) {
      const idx = line.split(/\s+/).slice(1).map((tok) => {
        const i = parseInt(tok.split("/")[0], 10);
        return i < 0 ? verts.length / 3 + i : i - 1;
      });
      for (let k = 1; k + 1 < idx.length; k++) {
        for (const vi of [idx[0], idx[k], idx[k + 1]]) {
          if (!(vi >= 0 && vi * 3 + 2 < verts.length)) throw new MeshParseError("INVALID_OBJ");
          out.push(verts[vi * 3], verts[vi * 3 + 1], verts[vi * 3 + 2]);
        }
      }
      if (out.length > MAX_TRIANGLES * 9) throw new MeshParseError("TOO_MANY_TRIANGLES");
    }
  }
  if (out.length === 0) throw new MeshParseError("INVALID_OBJ");
  return Float64Array.from(out);
}

const UNIT_TO_MM: Record<string, number> = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };

/**
 * 3MF `3D/3dmodel.model` XML'i: tüm `<mesh>` nesneleri birleştirilir. Bileşen/yapı dönüşümleri (transform)
 * yok sayılır — tek parça modellerde sonuç doğrudur, çok parçalı yerleşimlerde sınır kutusu yaklaşıktır.
 */
export function parse3mfModelXml(xml: string): Float64Array {
  const unit = /<model[^>]*\sunit="([a-z]+)"/i.exec(xml)?.[1]?.toLowerCase() ?? "millimeter";
  const scale = UNIT_TO_MM[unit] ?? 1;
  const out: number[] = [];
  const meshRe = /<mesh\b[^>]*>([\s\S]*?)<\/mesh>/g;
  const attr = (tag: string, name: string) => {
    const m = new RegExp(`\\s${name}="([^"]+)"`).exec(tag);
    return m ? Number(m[1]) : NaN;
  };
  for (let mm; (mm = meshRe.exec(xml)); ) {
    const body = mm[1];
    const verts: number[] = [];
    for (const v of body.match(/<vertex\b[^>]*>/g) ?? []) verts.push(attr(v, "x") * scale, attr(v, "y") * scale, attr(v, "z") * scale);
    for (const t of body.match(/<triangle\b[^>]*>/g) ?? []) {
      for (const name of ["v1", "v2", "v3"]) {
        const vi = attr(t, name);
        if (!(vi >= 0 && vi * 3 + 2 < verts.length)) throw new MeshParseError("INVALID_3MF");
        out.push(verts[vi * 3], verts[vi * 3 + 1], verts[vi * 3 + 2]);
      }
      if (out.length > MAX_TRIANGLES * 9) throw new MeshParseError("TOO_MANY_TRIANGLES");
    }
  }
  if (out.length === 0 || out.some((n) => !Number.isFinite(n))) throw new MeshParseError("INVALID_3MF");
  return Float64Array.from(out);
}

/* ── Ölçüm ──────────────────────────────────────────────────── */

export interface Rotation { x: number; y: number; z: number } // radyan; three.js Euler 'XYZ' ile aynı

/** three.js `Euler(x, y, z, 'XYZ')` → 3×3 döndürme matrisi (satır sırası) */
function rotationMatrix(r: Rotation): number[] {
  const [a, b, c] = [Math.cos(r.x), Math.sin(r.x), Math.cos(r.y)];
  const [d, e, f] = [Math.sin(r.y), Math.cos(r.z), Math.sin(r.z)];
  const ae = a * e, af = a * f, be = b * e, bf = b * f;
  return [
    c * e, -c * f, d,
    af + be * d, ae - bf * d, -b * c,
    bf - ae * d, be + af * d, a * c,
  ];
}

/**
 * Sınır kutusu + hacim. `rotation` verilirse (modelin kayıtlı yönelimi; görüntüleyici ve baskı yönü) köşeler
 * önce döndürülür. Hacim, işaretli dörtyüzlü toplamının mutlak değeridir (döndürmeden bağımsız).
 */
export function computeMeshStats(tri: TriangleSoup, rotation?: Rotation | null): MeshStats {
  const n = Math.floor(tri.length / 9);
  if (n === 0) throw new MeshParseError("EMPTY_MESH");
  const m = rotation && (rotation.x || rotation.y || rotation.z) ? rotationMatrix(rotation) : null;

  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let vol6 = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 9;
    const ax = tri[o], ay = tri[o + 1], az = tri[o + 2];
    const bx = tri[o + 3], by = tri[o + 4], bz = tri[o + 5];
    const cx = tri[o + 6], cy = tri[o + 7], cz = tri[o + 8];
    vol6 += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    for (let k = 0; k < 9; k += 3) {
      let x = tri[o + k], y = tri[o + k + 1], z = tri[o + k + 2];
      if (m) {
        const rx = m[0] * x + m[1] * y + m[2] * z;
        const ry = m[3] * x + m[4] * y + m[5] * z;
        const rz = m[6] * x + m[7] * y + m[8] * z;
        x = rx; y = ry; z = rz;
      }
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  }
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    triangles: n,
    x: r2(maxX - minX), y: r2(maxY - minY), z: r2(maxZ - minZ),
    volumeCm3: Math.round((Math.abs(vol6) / 6 / 1000) * 1000) / 1000,
  };
}

/** Kayıtlı model alanlarından planlayıcının istediği parça ölçüsü (ölçek doğrusal uygulanır) */
export function scaledPart(
  stats: { x: number; y: number; z: number },
  scaleFactor: number,
): { x: number; y: number; z: number } {
  return { x: stats.x * scaleFactor, y: stats.y * scaleFactor, z: stats.z * scaleFactor };
}

/**
 * Elle girilen ağırlığı dosyadan hesaplanan tahminin makul aralığına sıkıştırır (0,6×–2×).
 * Veritabanı tetikleyicisi (014) kullanıcı yazmalarında aynısını yapar; bu fonksiyon sunucunun service-role
 * yazmaları içindir (tetikleyici service-role'e karışmaz).
 */
export function clampWeightToEstimate(weight: number | null | undefined, est: number): number {
  const w = Number(weight);
  if (!(Number.isFinite(w) && w > 0)) return est;
  return Math.min(Math.max(w, Math.round(est * 0.6)), est * 2);
}

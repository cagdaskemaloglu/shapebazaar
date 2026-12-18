import { Unzip, UnzipInflate, strFromU8 } from "fflate";

/** 3MF içindeki model XML'inin açılmış hâlinin üst sınırı (zip bombasına karşı) */
export const MAX_3MF_XML_BYTES = 256 * 1024 * 1024;

export class Zip3mfError extends Error {}

/**
 * 3MF (zip) içinden ilk `3D/*.model` dosyasını açar.
 * Açılan bayt sayısı akış sırasında sayılır: başlıktaki boyut yalan söylese bile
 * `maxBytes` aşıldığı anda durur (zip bombası). Bulunamazsa `INVALID_3MF`.
 */
export function extract3mfModelXml(bytes: Uint8Array, maxBytes = MAX_3MF_XML_BYTES): string {
  const chunks: Uint8Array[] = [];
  let total = 0;
  let found = false;
  let done = false;
  let error: Zip3mfError | null = null;

  const unzip = new Unzip((file) => {
    if (found || !/^3D\/[^/]+\.model$/i.test(file.name)) return;
    found = true;
    if (typeof file.originalSize === "number" && file.originalSize > maxBytes) {
      error = new Zip3mfError("FILE_TOO_LARGE");
      return;
    }
    file.ondata = (err, chunk, final) => {
      if (error || done) return;
      if (err) { error = new Zip3mfError("INVALID_3MF"); return; }
      total += chunk.length;
      if (total > maxBytes) {
        error = new Zip3mfError("FILE_TOO_LARGE");
        file.terminate();
        return;
      }
      chunks.push(chunk);
      if (final) done = true;
    };
    file.start();
  });
  unzip.register(UnzipInflate);

  // Küçük parçalarla besle: sınır aşıldığında belleğe büyük blok açılmadan dur
  const STEP = 64 * 1024;
  try {
    for (let i = 0; i < bytes.length && !error && !done; i += STEP) {
      const end = Math.min(i + STEP, bytes.length);
      unzip.push(bytes.subarray(i, end), end === bytes.length);
    }
  } catch {
    if (!error) error = new Zip3mfError("INVALID_3MF");
  }

  if (error) throw error;
  if (!found || !done) throw new Zip3mfError("INVALID_3MF");

  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return strFromU8(out);
}

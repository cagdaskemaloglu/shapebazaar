import { unzipSync, strFromU8 } from "fflate";
import {
  parseStl, parseObj, parse3mfModelXml, computeMeshStats, estimateWeightGrams, clampWeightToEstimate, MeshParseError,
} from "@shapebazaar/shared";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

/** Ayrıştırılacak en büyük dosya (sunucusuz fonksiyonun belleğini korumak için) */
const MAX_FILE_BYTES = 80 * 1024 * 1024;

export type GeometryResult =
  | { ok: true; modelId: string; x: number; y: number; z: number; volumeCm3: number; estWeightGrams: number; weightGrams: number }
  | { ok: false; modelId: string; error: string };

/**
 * Modelin dosyasını depodan (özel `model-files`) SERVICE-ROLE ile indirir, geometriyi hesaplar ve modele yazar.
 * Çağıran, kullanıcının bu model üzerinde yetkili olduğunu (sahibi/admin) önceden doğrulamalıdır.
 */
export async function computeAndStoreGeometry(admin: Admin, modelId: string): Promise<GeometryResult> {
  const { data: model, error } = await admin
    .from("models")
    .select("id, file_url, file_format, rotation_x, rotation_y, rotation_z, weight_grams, dimension_x, dimension_y, dimension_z")
    .eq("id", modelId)
    .single();
  if (error || !model) return { ok: false, modelId, error: "MODEL_NOT_FOUND" };

  const fail = async (code: string): Promise<GeometryResult> => {
    await admin.from("models").update({
      geometry_status: "failed", geometry_error: code, geometry_computed_at: new Date().toISOString(),
    }).eq("id", modelId);
    return { ok: false, modelId, error: code };
  };

  try {
    const { data: blob, error: dlErr } = await admin.storage.from("model-files").download(model.file_url);
    if (dlErr || !blob) return await fail("DOWNLOAD_FAILED");
    if (blob.size > MAX_FILE_BYTES) return await fail("FILE_TOO_LARGE");
    const bytes = new Uint8Array(await blob.arrayBuffer());

    const format = String(model.file_format ?? "").toLowerCase();
    let tris: Float64Array;
    if (format === "stl") tris = parseStl(bytes);
    else if (format === "obj") tris = parseObj(new TextDecoder().decode(bytes));
    else if (format === "3mf") {
      const files = unzipSync(bytes, { filter: (f) => /^3D\/.+\.model$/i.test(f.name) });
      const xml = Object.values(files)[0];
      if (!xml) return await fail("INVALID_3MF");
      tris = parse3mfModelXml(strFromU8(xml));
    } else return await fail("UNSUPPORTED_FORMAT");

    const stats = computeMeshStats(tris, {
      x: Number(model.rotation_x) || 0, y: Number(model.rotation_y) || 0, z: Number(model.rotation_z) || 0,
    });
    if (!(stats.x > 0 && stats.y > 0 && stats.z > 0 && stats.volumeCm3 > 0)) return await fail("DEGENERATE_MESH");

    const est = estimateWeightGrams(stats.volumeCm3);
    const weight = clampWeightToEstimate(model.weight_grams, est);
    const { error: upErr } = await admin.from("models").update({
      bbox_x_mm: stats.x, bbox_y_mm: stats.y, bbox_z_mm: stats.z,
      volume_cm3: stats.volumeCm3,
      est_weight_grams: est,
      weight_grams: weight,
      // Elle girilmemiş ölçüleri ürün sayfasında göstermek için doldur
      ...(model.dimension_x == null && model.dimension_y == null && model.dimension_z == null
        ? { dimension_x: stats.x, dimension_y: stats.y, dimension_z: stats.z } : {}),
      geometry_status: "ok", geometry_error: null, geometry_computed_at: new Date().toISOString(),
    }).eq("id", modelId);
    if (upErr) {
      console.error("[geometry] update error:", upErr);
      return { ok: false, modelId, error: "UPDATE_FAILED" };
    }
    return { ok: true, modelId, ...stats, estWeightGrams: est, weightGrams: weight };
  } catch (e) {
    if (e instanceof MeshParseError) return await fail(e.message);
    console.error("[geometry] error:", e);
    return await fail("PARSE_FAILED");
  }
}

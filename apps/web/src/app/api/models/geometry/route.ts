import { NextRequest, NextResponse } from "next/server";
import { createRequestClient } from "@/lib/supabase/requestClient";
import { createAdminClient } from "@/lib/supabase/admin";
import { computeAndStoreGeometry } from "@/lib/modelGeometry";

export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BACKFILL_BATCH = 10;

/**
 * Model geometrisini (sınır kutusu, hacim, tahmini ağırlık) dosyadan hesaplar — sunucuda, service-role ile.
 *  - `{ modelId }`: modelin sahibi veya admin. Yükleme sayfası model kaydından hemen sonra çağırır.
 *  - `{ backfill: true }`: yalnız admin; geometrisi hiç hesaplanmamış en fazla 10 modeli işler (`remaining` döner).
 * Sonuç istemciden gelen hiçbir ölçüye/ağırlığa dayanmaz.
 */
export async function POST(req: NextRequest) {
  const { user } = await createRequestClient(req);
  if (!user) return NextResponse.json({ error: "Giriş yapmanız gerekiyor" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const admin = createAdminClient();
  const { data: me } = await admin.from("profiles").select("role").eq("id", user.id).single();
  const isAdmin = me?.role === "admin";

  if (body?.backfill === true) {
    if (!isAdmin) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 });
    const { data: pending } = await admin.from("models").select("id").is("geometry_status", null).limit(BACKFILL_BATCH);
    const results = [];
    for (const m of pending ?? []) results.push(await computeAndStoreGeometry(admin, m.id));
    const { count } = await admin.from("models").select("id", { count: "exact", head: true }).is("geometry_status", null);
    return NextResponse.json({ processed: results, remaining: count ?? 0 });
  }

  const modelId = body?.modelId;
  if (typeof modelId !== "string" || !UUID_RE.test(modelId)) {
    return NextResponse.json({ error: "modelId gerekli" }, { status: 400 });
  }
  const { data: model } = await admin.from("models").select("designer_id").eq("id", modelId).single();
  if (!model) return NextResponse.json({ error: "Model bulunamadı" }, { status: 404 });
  if (model.designer_id !== user.id && !isAdmin) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 });

  const result = await computeAndStoreGeometry(admin, modelId);
  return NextResponse.json(result, { status: result.ok ? 200 : 422 });
}

import { NextRequest, NextResponse } from "next/server";
import { canViewModelFile, MODEL_VIEW_URL_TTL_SECONDS } from "@shapebazaar/shared";
import { createRequestClient } from "@/lib/supabase/requestClient";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 3D görüntüleyici için modelin dosyasına KISA SÜRELİ imzalı adres verir (`model-files` özel bucket).
 * Kural `canViewModelFile`: yayındaki model herkese; yayında olmayan yalnız sahibine ve admin'e.
 * Herkese açık kalıcı adres (`getPublicUrl`) kullanılmaz — bucket private olduğunda o adres çalışmaz,
 * public olduğunda ise yayında olmayan dahil her dosyayı herkese açar.
 * Kimlik isteğe bağlıdır (cookie ya da mobil Bearer).
 */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json({ error: "INVALID_ID" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: model } = await admin
    .from("models")
    .select("designer_id, file_url, is_published")
    .eq("id", id)
    .maybeSingle();
  if (!model?.file_url) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  let userId: string | null = null;
  let isAdmin = false;
  if (!model.is_published) {
    const { user } = await createRequestClient(req);
    userId = user?.id ?? null;
    if (userId) {
      const { data: me } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle();
      isAdmin = me?.role === "admin";
    }
  }

  const allowed = canViewModelFile({
    isPublished: !!model.is_published,
    designerId: model.designer_id ?? null,
    userId,
    isAdmin,
  });
  // Yetkisiz isteğe "yok" deriz: yayında olmayan modelin varlığını da sızdırmayız.
  if (!allowed) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const { data, error } = await admin.storage
    .from("model-files")
    .createSignedUrl(model.file_url, MODEL_VIEW_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) {
    console.error("[view-url] imzalı adres üretilemedi:", id, error?.message);
    return NextResponse.json({ error: "SIGN_FAILED" }, { status: 502 });
  }

  return NextResponse.json(
    { url: data.signedUrl, expiresIn: MODEL_VIEW_URL_TTL_SECONDS },
    { headers: { "Cache-Control": "no-store" } }
  );
}

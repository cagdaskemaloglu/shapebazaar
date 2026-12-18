import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminGuard";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Admin sorun kuyruğu: açıklar önce; sipariş özeti ve fotoğraflar (10 dk'lık imzalı adres, bucket özel). */
export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  const admin = createAdminClient();

  const { data: rows, error } = await admin
    .from("order_disputes")
    .select("id, order_id, reason, description, photo_paths, status, admin_note, created_at, resolved_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    console.error("[admin/disputes] okunamadı:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const orderIds = [...new Set((rows ?? []).map((r) => r.order_id))];
  const orders: Record<string, { status: string; total_amount: number; recipient_name: string | null; city: string | null; refund_pending: boolean | null }> = {};
  if (orderIds.length) {
    const { data } = await admin.from("orders")
      .select("id, status, total_amount, recipient_name, city, refund_pending").in("id", orderIds);
    for (const o of data ?? []) orders[o.id] = o;
  }

  const allPaths = (rows ?? []).flatMap((r) => (r.photo_paths as string[] | null) ?? []);
  const urls: Record<string, string> = {};
  if (allPaths.length) {
    const { data } = await admin.storage.from("dispute-photos").createSignedUrls(allPaths, 600);
    for (const u of data ?? []) if (u.path && u.signedUrl) urls[u.path] = u.signedUrl;
  }

  const disputes = (rows ?? [])
    .map((r) => ({
      ...r,
      photos: ((r.photo_paths as string[] | null) ?? []).map((p) => urls[p]).filter(Boolean),
      order: orders[r.order_id] ?? null,
    }))
    .sort((a, b) => Number(b.status === "open") - Number(a.status === "open"));
  return NextResponse.json({ disputes });
}

/**
 * Karar: `resolved` (çözüldü: yeniden baskı/iade ayarlandı) ya da `rejected` (haksız). Yalnız açık bildirim.
 * Kapanınca sipariş kargodaysa otomatik teslim onayı yeniden mümkün olur. Para iadesi gerekiyorsa admin
 * Siparişler sekmesindeki iade akışını kullanır (bu uç para hareketi yapmaz).
 */
export async function POST(req: NextRequest) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  const body = await req.json().catch(() => null);
  const id = body?.id;
  const action = body?.action;
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 2000) : "";
  if (typeof id !== "string" || !UUID_RE.test(id) || (action !== "resolved" && action !== "rejected")) {
    return NextResponse.json({ code: "INVALID_REQUEST" }, { status: 400 });
  }
  if (action === "rejected" && note.length < 3) {
    return NextResponse.json({ code: "NOTE_REQUIRED" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("order_disputes")
    .update({ status: action, admin_note: note || null, resolved_at: new Date().toISOString(), resolved_by: guard.user.id })
    .eq("id", id)
    .eq("status", "open")
    .select("id, status");
  if (error) {
    console.error("[admin/disputes] güncellenemedi:", error);
    return NextResponse.json({ code: "SAVE_FAILED" }, { status: 500 });
  }
  if (!data?.length) return NextResponse.json({ code: "DISPUTE_NOT_OPEN" }, { status: 409 });
  return NextResponse.json({ ok: true, status: data[0].status });
}

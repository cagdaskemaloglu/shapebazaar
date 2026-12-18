import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { createRequestClient } from "@/lib/supabase/requestClient";
import { createAdminClient } from "@/lib/supabase/admin";
import { escapeHtml } from "@/lib/html";
import { rateLimit } from "@/lib/rateLimit";
import {
  DISPUTE_MAX_PHOTOS, DISPUTE_MAX_PHOTO_BYTES, DISPUTE_PHOTO_TYPES, canOpenDispute, validateDispute,
} from "@/lib/disputes";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Alıcı: kendi siparişinin sorun bildirimleri (durum + admin notu) */
export async function GET(req: NextRequest) {
  const { user } = await createRequestClient(req);
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  const orderId = req.nextUrl.searchParams.get("orderId");
  if (!orderId || !UUID_RE.test(orderId)) return NextResponse.json({ code: "INVALID_ORDER" }, { status: 400 });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("order_disputes")
    .select("id, reason, description, status, admin_note, created_at, resolved_at")
    .eq("order_id", orderId)
    .eq("buyer_id", user.id)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ code: "LOAD_FAILED" }, { status: 500 });
  return NextResponse.json({ disputes: data ?? [] });
}

/**
 * Alıcı "Sorun bildir": neden + açıklama + en çok 4 fotoğraf (multipart). Yalnız siparişin sahibi; sipariş
 * kargodaysa ya da teslimden sonra 30 gün içindeyse. Açık bildirim varken otomatik teslim onayı yapılmaz
 * (`api/cron/auto-confirm-delivery`). Yazma service-role (tablo kullanıcıya kapalı, 024).
 */
export async function POST(req: NextRequest) {
  const { user } = await createRequestClient(req);
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  if (!rateLimit(`dispute:${user.id}`, 5, 3600_000)) {
    return NextResponse.json({ code: "RATE_LIMITED" }, { status: 429 });
  }

  const form = await req.formData().catch(() => null);
  const orderId = form?.get("orderId");
  if (!form || typeof orderId !== "string" || !UUID_RE.test(orderId)) {
    return NextResponse.json({ code: "INVALID_ORDER" }, { status: 400 });
  }
  const v = validateDispute(form.get("reason"), form.get("description"));
  if (!v.ok) return NextResponse.json({ code: v.code }, { status: 400 });

  const photos = form.getAll("photos").filter((p): p is File => typeof p !== "string" && p.size > 0);
  if (photos.length > DISPUTE_MAX_PHOTOS) return NextResponse.json({ code: "TOO_MANY_PHOTOS" }, { status: 400 });
  for (const p of photos) {
    if (!DISPUTE_PHOTO_TYPES[p.type]) return NextResponse.json({ code: "INVALID_PHOTO_TYPE" }, { status: 400 });
    if (p.size > DISPUTE_MAX_PHOTO_BYTES) return NextResponse.json({ code: "PHOTO_TOO_LARGE" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("orders")
    .select("id, buyer_id, status, delivered_at, recipient_name")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || order.buyer_id !== user.id) return NextResponse.json({ code: "ORDER_NOT_FOUND" }, { status: 404 });
  if (!canOpenDispute(order)) return NextResponse.json({ code: "NOT_ALLOWED" }, { status: 409 });

  const disputeId = crypto.randomUUID();
  const paths: string[] = [];
  for (const [i, p] of photos.entries()) {
    const path = `${orderId}/${disputeId}/${i + 1}.${DISPUTE_PHOTO_TYPES[p.type]}`;
    const { error } = await admin.storage.from("dispute-photos")
      .upload(path, Buffer.from(await p.arrayBuffer()), { contentType: p.type, upsert: false });
    if (error) {
      console.error("[dispute] fotoğraf yüklenemedi:", error);
      if (paths.length) await admin.storage.from("dispute-photos").remove(paths);
      return NextResponse.json({ code: "UPLOAD_FAILED" }, { status: 500 });
    }
    paths.push(path);
  }

  const { error } = await admin.from("order_disputes").insert({
    id: disputeId, order_id: orderId, buyer_id: user.id,
    reason: v.value.reason, description: v.value.description, photo_paths: paths,
  });
  if (error) {
    if (paths.length) await admin.storage.from("dispute-photos").remove(paths);
    if (error.code === "23505") return NextResponse.json({ code: "DISPUTE_EXISTS" }, { status: 409 });
    console.error("[dispute] kayıt yazılamadı:", error);
    return NextResponse.json({ code: "SAVE_FAILED" }, { status: 500 });
  }

  if (process.env.RESEND_API_KEY) {
    try {
      await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: "noreply@shapebazaar.com",
        to: "hello@shapebazaar.com",
        subject: `Sorun bildirimi (${v.value.reason}): sipariş #${orderId.slice(0, 8)}`,
        html: `
          <h2>Yeni sorun bildirimi</h2>
          <p><strong>Sipariş:</strong> #${orderId.slice(0, 8)} (${escapeHtml(order.status)}) · ${escapeHtml(String(order.recipient_name ?? ""))}</p>
          <p><strong>Neden:</strong> ${escapeHtml(v.value.reason)} · <strong>Fotoğraf:</strong> ${paths.length}</p>
          <hr /><p>${escapeHtml(v.value.description).replace(/\n/g, "<br />")}</p>
          <p>Admin paneli › Sorunlar sekmesinden karar verin. Açık bildirim varken otomatik teslim onayı yapılmaz.</p>
        `,
      });
    } catch (e) {
      console.error("[dispute] e-posta gönderilemedi:", e);
    }
  }
  return NextResponse.json({ ok: true, id: disputeId });
}

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PRINT_PHOTO_MIN, evaluatePrintPhotoGate } from "@shapebazaar/shared";

/**
 * Yazıcı ortağı kargo bilgilerini girip işi tamamladığında çağrılır.
 * NOT: Kazanç burada DAĞITILMAZ — kazanç, müşteri "Teslim Aldım" deyip
 * /api/orders/confirm-delivery çağrıldığında dağıtılır.
 */
export async function POST(req: NextRequest) {
  const { jobId, trackingNumber, cargoCompany } = await req.json();
  if (typeof jobId !== "string" || typeof trackingNumber !== "string" || !trackingNumber.trim()) {
    return NextResponse.json({ error: "jobId ve trackingNumber gerekli" }, { status: 400 });
  }

  const userClient = await createClient();
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Giriş yapmanız gerekiyor" }, { status: 401 });
  }

  const admin = createAdminClient();

  // Bu işin gerçekten bu yazıcı ortağına ait olduğunu doğrula
  const { data: job, error: jobFindErr } = await admin
    .from("print_jobs")
    .select("id, order_id, order_item_id, printer_id, status, photos_required")
    .eq("id", jobId)
    .single();

  if (jobFindErr || !job || job.printer_id !== user.id) {
    return NextResponse.json({ error: "Bu iş size ait değil" }, { status: 403 });
  }
  if (job.status === "done") {
    return NextResponse.json({ error: "Bu iş zaten tamamlanmış" }, { status: 409 });
  }

  // Kargo bilgisi girilebilmesi için her ürün için en az PRINT_PHOTO_MIN fotoğraf yüklenmiş VE admin
  // tarafından onaylanmış olmalı (uzaktaki yazıcının modeli düzgün basıp basmadığını admin görür).
  // Özellikten önce oluşmuş işlerde `photos_required` = false → şart yok.
  if (job.photos_required) {
    // Parti işi (015) yalnız kendi satırı için fotoğraf şartına tabidir
    let itemsQuery = admin.from("order_items").select("id").eq("order_id", job.order_id);
    if (job.order_item_id) itemsQuery = itemsQuery.eq("id", job.order_item_id);
    const { data: items } = await itemsQuery;
    const itemIds = (items ?? []).map((i) => i.id);
    const { data: photos } = await admin
      .from("print_photos")
      .select("order_item_id, status")
      .eq("printer_id", user.id)
      .in("order_item_id", itemIds.length ? itemIds : ["00000000-0000-0000-0000-000000000000"]);

    const gate = evaluatePrintPhotoGate(itemIds, photos ?? [], PRINT_PHOTO_MIN);
    if (!gate.ok) {
      return NextResponse.json(
        gate.reason === "UPLOAD_MORE"
          ? { error: `Her ürün için en az ${PRINT_PHOTO_MIN} fotoğraf yüklemelisiniz`, code: "PHOTOS_REQUIRED" }
          : { error: "Fotoğraflar henüz admin tarafından onaylanmadı", code: "PHOTOS_NOT_APPROVED" },
        { status: 422 }
      );
    }
  }

  const tracking = trackingNumber.trim().slice(0, 64);
  const company  = typeof cargoCompany === "string" ? cargoCompany.trim().slice(0, 64) || null : null;
  const { data: shipped, error: jobUpdateErr } = await admin
    .from("print_jobs")
    .update({ status: "done", printed_at: new Date().toISOString(), shipped_at: new Date().toISOString(),
              tracking_number: tracking, cargo_company: company })
    .eq("id", jobId)
    .neq("status", "done")
    .select("id");

  if (jobUpdateErr) {
    console.error("[partner/ship] print_jobs update error:", jobUpdateErr);
    return NextResponse.json({ error: "İş güncellenemedi" }, { status: 500 });
  }
  if (!shipped?.length) return NextResponse.json({ error: "Bu iş zaten tamamlanmış" }, { status: 409 });

  // Sipariş: tüm (iptal edilmemiş) işler kargolandıysa 'shipped', değilse 'in_print' (toplu siparişte kısmi kargo).
  // Siparişin takip alanında tüm kolilerin numaraları görünür (alıcı ekranları tek alan okur).
  const { data: jobs } = await admin
    .from("print_jobs")
    .select("status, tracking_number, cargo_company, batch_no")
    .eq("order_id", job.order_id)
    .neq("status", "failed")
    .order("batch_no");
  const all = jobs ?? [];
  const allShipped = all.length > 0 && all.every((j) => j.status === "done");
  const trackingAll = all.filter((j) => j.tracking_number).map((j) => j.tracking_number).join(", ") || tracking;
  const companies = [...new Set(all.map((j) => j.cargo_company).filter(Boolean))].join(", ") || company;

  const { error: orderUpdateErr } = await admin
    .from("orders")
    .update({
      status:          allShipped ? "shipped" : "in_print",
      tracking_number: trackingAll.slice(0, 500),
      cargo_company:   companies,
    })
    .eq("id", job.order_id)
    .in("status", ["paid", "in_print", "printed"]);

  if (orderUpdateErr) {
    console.error("[partner/ship] orders update error:", orderUpdateErr);
    return NextResponse.json({ error: "Sipariş güncellenemedi" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, orderId: job.order_id });
}

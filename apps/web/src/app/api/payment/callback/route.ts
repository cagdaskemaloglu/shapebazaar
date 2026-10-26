import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendOrderConfirmation } from "@/lib/email/resend";
import { getPaytrConfig, verifyCallback, oidToOrderId, decideCallbackAction } from "@/lib/paytr";

/**
 * PayTR "Bildirim URL" — ödemenin KESİN sonucu buraya, PayTR sunucusundan asenkron POST ile gelir
 * (PayTR panelinde: Destek & Kurulum > Ayarlar > Bildirim URL Ayarları'na bu adres yazılmalı:
 *  https://www.shapebazaar.com/api/payment/callback).
 *
 *  - Kullanıcı oturumu YOK (sunucudan sunucuya) → service-role client; güvenlik, bildirimin HASH ile
 *    doğrulanmasından gelir: hash'i geçemeyen sahte "başarılı ödeme" bildirimi işlenmez.
 *  - Aynı bildirim birden çok kez gelebilir → her adım idempotent (durum geçişi koşullu UPDATE, yazıcı
 *    işi UPSERT). İşlendiğinde düz metin `OK` döner (aksi halde PayTR sonsuza dek tekrar dener).
 *  - Geçici bir hata olursa (veritabanı vb.) `OK` DÖNÜLMEZ → PayTR daha sonra yeniden dener.
 *  - Karar mantığı `decideCallbackAction` (saf fonksiyon, birim testli): tutar eksikse veya sipariş zaten
 *    iptal edilmişse sipariş ödenmiş sayılmaz, "iade bekliyor" (refund_pending) işaretlenir.
 */
const OK = () => new NextResponse("OK", { status: 200, headers: { "Content-Type": "text/plain" } });

export async function POST(req: NextRequest) {
  const cfg = getPaytrConfig();
  if (!cfg) {
    console.error("[paytr callback] PayTR yapılandırması eksik — bildirim işlenemedi (PayTR yeniden deneyecek)");
    return new NextResponse("config error", { status: 500 });
  }

  const form = await req.formData().catch(() => null);
  const field = (k: string) => (form?.get(k) ?? "").toString();
  const n = {
    merchant_oid: field("merchant_oid"),
    status:       field("status"),
    total_amount: field("total_amount"),
    hash:         field("hash"),
  };

  if (!verifyCallback(cfg, n)) {
    console.error("[paytr callback] HASH DOĞRULANAMADI — sahte/bozuk bildirim, işlenmedi. oid:", n.merchant_oid);
    return new NextResponse("bad hash", { status: 400 });
  }

  const admin = createAdminClient();
  const orderId = oidToOrderId(n.merchant_oid);

  const { data: order, error: findErr } = orderId
    ? await admin.from("orders").select("id, status, total_amount, buyer_id, recipient_name, refund_pending").eq("id", orderId).maybeSingle()
    : { data: null, error: null };
  if (findErr) {
    console.error("[paytr callback] sipariş okunamadı:", findErr);
    return new NextResponse("db error", { status: 500 });
  }

  const action = decideCallbackAction(order, n);
  console.log("[paytr callback]", n.merchant_oid, n.status, n.total_amount, "→", action.kind, "reason" in action ? action.reason : "");

  /** Ödenmiş siparişin yazıcı işi (UNIQUE order_id → tekrar çağrı güvenli). Hata → false (PayTR yeniden denesin). */
  async function ensurePrintJob(o: { id: string; buyer_id: string }): Promise<boolean> {
    const { data: buyerProfile } = await admin.from("profiles").select("region").eq("id", o.buyer_id).maybeSingle();
    const region = buyerProfile?.region ?? "TR";
    await admin.from("orders").update({ buyer_region: region }).eq("id", o.id);
    const { error } = await admin
      .from("print_jobs")
      .upsert({ order_id: o.id, status: "available", region }, { onConflict: "order_id", ignoreDuplicates: true });
    if (error) console.error("[paytr callback] print_job upsert error:", error);
    return !error;
  }

  switch (action.kind) {
    case "MARK_PAID": {
      // Koşullu geçiş: yalnızca hâlâ 'pending' ise → eşzamanlı/tekrar bildirim ikinci kez işleyemez
      const { data: updated, error } = await admin
        .from("orders")
        .update({ status: "paid", paid_at: new Date().toISOString() })
        .eq("id", order!.id)
        .eq("status", "pending")
        .select("id, buyer_id, recipient_name, total_amount")
        .maybeSingle();
      if (error) { console.error("[paytr callback] paid güncellenemedi:", error); return new NextResponse("db error", { status: 500 }); }
      if (!updated) return OK(); // başka bir bildirim önce işledi

      // Onay e-postası yazıcı işinden ÖNCE gönderilir: iş oluşturma geçici hata verirse PayTR bildirimi yeniden dener,
      // ama o denemede sipariş artık 'paid' görünür ve e-posta bir daha gönderilmez (e-posta yalnızca bu dalda).
      // NOT: Tasarımcı ve yazıcı ortağı kazançları burada DAĞITILMIYOR; müşteri "Teslim Aldım" deyince
      // /api/orders/confirm-delivery hesaplayıp cüzdanlara yansıtır.
      const [{ data: items }, { data: authUser }, { data: buyerProfile }] = await Promise.all([
        admin.from("order_items").select("model_title").eq("order_id", updated.id),
        admin.auth.admin.getUserById(updated.buyer_id),
        admin.from("profiles").select("region").eq("id", updated.buyer_id).maybeSingle(),
      ]);
      const buyerLocale = (buyerProfile?.region ?? "TR") === "TR" ? "tr" : "en";
      if (authUser?.user?.email) {
        await sendOrderConfirmation({
          to:          authUser.user.email,
          buyerName:   updated.recipient_name ?? (buyerLocale === "tr" ? "Müşteri" : "Customer"),
          modelTitle:  items?.map((i) => i.model_title).join(", ") ?? "Model",
          orderId:     updated.id,
          totalAmount: updated.total_amount,
          locale:      buyerLocale,
        }).catch(console.error);
      }

      if (!(await ensurePrintJob(updated))) return new NextResponse("job error", { status: 500 });
      return OK();
    }

    case "MARK_FAILED": {
      const { error } = await admin
        .from("orders")
        .update({ status: "cancelled", cancel_reason: "payment_failed" })
        .eq("id", order!.id)
        .eq("status", "pending");
      if (error) { console.error("[paytr callback] iptal yazılamadı:", error); return new NextResponse("db error", { status: 500 }); }
      return OK();
    }

    case "FLAG_REFUND": {
      // Para PayTR'da tahsil edildi ama sipariş ödenmiş sayılamaz → iade bekliyor (admin panelinden iade edilir)
      console.error("[paytr callback] İADE GEREKLİ:", action.reason, "sipariş:", order!.id, "tahsil edilen (kuruş):", n.total_amount);
      const patch: Record<string, unknown> = { refund_pending: true };
      if (action.cancelOrder) { patch.status = "cancelled"; patch.cancel_reason = action.reason; }
      const { error } = await admin.from("orders").update(patch).eq("id", order!.id);
      if (error) { console.error("[paytr callback] iade işareti yazılamadı:", error); return new NextResponse("db error", { status: 500 }); }
      return OK();
    }

    case "IGNORE": {
      // Tekrarlanan başarılı bildirimde yazıcı işinin var olduğunu garanti et (ilk bildirimde iş oluşturma
      // hata verdiyse PayTR'ın yeniden denemesi bu yoldan gelir; sipariş zaten 'paid' görünür).
      if (action.reason === "already_processed" && n.status === "success" && order && ["paid", "in_print", "printed"].includes(order.status)) {
        if (!(await ensurePrintJob({ id: order.id, buyer_id: order.buyer_id }))) return new NextResponse("job error", { status: 500 });
      }
      return OK();
    }
  }
}

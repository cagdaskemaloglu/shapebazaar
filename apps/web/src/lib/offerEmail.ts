import type { createAdminClient } from "@/lib/supabase/admin";
import { sendPrintOffer } from "@/lib/email/resend";

type Admin = ReturnType<typeof createAdminClient>;

export interface OfferForEmail {
  order_id: string;
  order_item_id: string | null;
  quantity: number | null;
  offered_to: string | null;
  offer_expires_at: string | null;
  ship_by: string | null;
}

/**
 * Yeni teklif edilen partilerin yazıcılarına e-posta gönderir. En iyi çaba: hata akışı durdurmaz, yalnız loglanır.
 * Çağıran yalnız GERÇEKTEN yeni oluşturulan/yeniden atanan teklifleri verir (tekrar gelen bildirimde çift e-posta olmasın).
 * Adres bilgisi gönderilmez (yalnız il); alıcının adı/adresi teklif kabul edilince panelde açılır.
 */
export async function notifyPrintOffers(admin: Admin, offers: OfferForEmail[]): Promise<number> {
  const list = offers.filter((o) => o.offered_to && o.offer_expires_at);
  if (list.length === 0) return 0;

  const printerIds = [...new Set(list.map((o) => o.offered_to as string))];
  const itemIds = [...new Set(list.map((o) => o.order_item_id).filter(Boolean))] as string[];
  const orderIds = [...new Set(list.map((o) => o.order_id))];

  const [{ data: profiles }, { data: items }, { data: orders }] = await Promise.all([
    admin.from("profiles").select("id, full_name, username, region").in("id", printerIds),
    itemIds.length ? admin.from("order_items").select("id, model_title").in("id", itemIds) : Promise.resolve({ data: [] as { id: string; model_title: string | null }[] }),
    admin.from("orders").select("id, city").in("id", orderIds),
  ]);
  const profileOf = new Map((profiles ?? []).map((p) => [p.id, p]));
  const titleOf = new Map((items ?? []).map((i) => [i.id, i.model_title]));
  const cityOf = new Map((orders ?? []).map((o) => [o.id, o.city as string | null]));

  let sent = 0;
  for (const o of list) {
    try {
      const { data } = await admin.auth.admin.getUserById(o.offered_to as string);
      const email = data?.user?.email;
      if (!email) continue;
      const p = profileOf.get(o.offered_to as string);
      const locale = (p?.region ?? "TR") === "TR" ? "tr" : "en";
      await sendPrintOffer({
        to: email,
        printerName: p?.full_name || (p?.username ? `@${p.username}` : locale === "tr" ? "Yazıcı ortağımız" : "Partner"),
        modelTitle: (o.order_item_id && titleOf.get(o.order_item_id)) || "Model",
        quantity: o.quantity ?? 1,
        city: cityOf.get(o.order_id) ?? null,
        expiresAt: o.offer_expires_at as string,
        shipBy: o.ship_by,
        locale,
      });
      sent++;
    } catch (e) {
      console.error("[offers] teklif e-postası gönderilemedi:", o.offered_to, e);
    }
  }
  return sent;
}

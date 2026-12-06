import { NextRequest, NextResponse } from "next/server";
import { createRequestClient } from "@/lib/supabase/requestClient";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getPaytrConfig, createPaytrToken, orderIdToOid, clientIp, PAYTR_PAYMENT_URL,
} from "@/lib/paytr";
import { SITE_URL } from "@/lib/siteUrl";
import { MAX_ORDER_QUANTITY } from "@/lib/orderLimits";
import { collectModelIds, priceCart, PRICE_TOLERANCE_TL, normalizeTrPhone, type ModelPricingRow } from "@shapebazaar/shared";

export async function POST(req: NextRequest) {
  try {
    const { supabase, user } = await createRequestClient(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const address = body?.address;

    // Teslimat adresi: ad, şehir ve adres zorunlu (web CartDrawer ve mobil sepetle aynı)
    const str = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
    if (!address || !str(address.name, 120) || !str(address.city, 80) || !str(address.line1, 300) ||
        (address.phone != null && (typeof address.phone !== "string" || address.phone.length > 32)) ||
        (address.district != null && (typeof address.district !== "string" || address.district.length > 80))) {
      return NextResponse.json({ error: "Teslimat adresi eksik veya geçersiz", code: "INVALID_ADDRESS" }, { status: 400 });
    }

    const cfg = getPaytrConfig();
    if (!cfg) {
      console.error("[payment/init] PayTR yapılandırması eksik: PAYTR_MERCHANT_ID / PAYTR_MERCHANT_KEY / PAYTR_MERCHANT_SALT / PAYTR_TEST_MODE(0|1)");
      return NextResponse.json({ error: "Ödeme sistemi şu an kullanılamıyor", code: "PAYMENT_NOT_CONFIGURED" }, { status: 503 });
    }
    const locale: "tr" | "en" = body?.locale === "en" ? "en" : "tr";

    // ── FİYAT: istemcinin gönderdiği tutarlara GÜVENME ─────────────────────────────────────
    // Tasarım ücreti ve ağırlık veritabanından okunur, tutar sunucuda yeniden hesaplanır. Aksi halde
    // giriş yapmış herkes sepet tutarını ve `designPrice`'ı (tasarımcı kazancının dayanağı) kendisi yazabilirdi.
    const modelIds = collectModelIds(body?.items);
    if (!modelIds) return NextResponse.json({ error: "Sepet geçersiz", code: "INVALID_ITEM" }, { status: 400 });

    const adminForPricing = createAdminClient();
    const { data: modelRows, error: modelErr } = await adminForPricing
      .from("models")
      .select("id, title, base_price, is_free, weight_grams, is_published")
      .in("id", modelIds);
    if (modelErr) {
      console.error("Price lookup error:", modelErr);
      return NextResponse.json({ error: "Fiyat hesaplanamadı" }, { status: 500 });
    }

    const priced = priceCart(
      body.items,
      new Map((modelRows ?? []).map((m) => [m.id, m as ModelPricingRow])),
      { maxQuantity: MAX_ORDER_QUANTITY }, // toptan kapalıysa 1; adet ve kademe fiyatı YALNIZ sunucuda hesaplanır
    );
    if (!priced.ok) return NextResponse.json({ error: priced.message, code: priced.code }, { status: 400 });

    // İstemcinin gördüğü toplam sunucununkinden farklıysa (tasarımcı fiyatı değiştirdi, eski sepet) kullanıcı
    // bilmeden farklı tutar ödemesin: işlemi durdur, güncel tutarı döndür.
    const clientTotal = Number(body.grandTotal);
    if (!Number.isFinite(clientTotal) || Math.abs(clientTotal - priced.grandTotal) > PRICE_TOLERANCE_TL) {
      return NextResponse.json(
        { error: "Sepetteki fiyatlar güncellendi. Lütfen sepetinizi kontrol edip tekrar deneyin.", code: "PRICE_CHANGED", serverTotal: priced.grandTotal },
        { status: 409 }
      );
    }

    const items = priced.items;
    const { subtotal, shipping, grandTotal, platformFee } = priced;

    // `phone` artık kullanıcı JWT'siyle okunamaz (012) → service-role (kullanıcı yukarıda doğrulandı)
    const { data: profile } = await adminForPricing
      .from("profiles")
      .select("full_name, phone")
      .eq("id", user.id)
      .single();

    // `05XX…` yazımı eskiden "+9005XX…" oluyordu: önce profil, sonra sepetteki adres telefonu E.164'e çevrilir
    const phone = normalizeTrPhone(profile?.phone) ?? normalizeTrPhone(address.phone) ?? "+905000000000";

    // Sipariş UUID'si önceden üretilir: PayTR `merchant_oid` = UUID'nin tiresiz hâli (yalnızca alfanümerik kabul eder);
    // bildirimde (callback) siparişi bu sayede doğrudan bulur.
    const orderId = crypto.randomUUID();
    const oid = orderIdToOid(orderId);

    // Siparişi kaydet. Kullanıcı yukarıda doğrulandı (cookie/Bearer); yazmalar admin client ile
    // yapılır — `order_items` için hiç INSERT policy yok (006) ve `orders` için de kullanıcıya
    // INSERT/UPDATE hakkı vermek alıcının status/total_amount'u kendi eliyle yazmasına izin verir.
    const admin = adminForPricing;
    const { error: orderErr } = await admin.from("orders").insert({
      id:             orderId,
      buyer_id:       user.id,
      status:         "pending",
      shipping_cost:  shipping,
      platform_fee:   platformFee,
      total_amount:   grandTotal,
      recipient_name: address.name,
      address_line1:  address.line1,
      city:           address.city,
      district:       address.district ?? "",
      phone:          address.phone    ?? "",
      payment_id:     oid,
    });

    if (orderErr) {
      console.error("Order insert error:", orderErr);
      return NextResponse.json({ error: "Sipariş oluşturulamadı" }, { status: 500 });
    }

    // Order items
    const { error: itemsErr } = await admin.from("order_items").insert(
      items.map((item) => ({
        order_id:      orderId,
        model_id:      item.modelId,
        model_title:   item.modelTitle,
        material:      item.material,
        color_name:    item.colorName,
        color_hex:     item.colorHex,
        scale_percent: parseFloat(item.scale) || 100, // "Özel" → NaN → 100
        infill:        item.infill,
        // 013: model_price / print_cost / item_total SATIR toplamıdır (birim × adet; tasarım ücreti kademeli)
        model_price:   item.designPrice,
        print_cost:    item.printCost,
        item_total:    item.itemTotal,
        quantity:            item.quantity,
        tier_min_quantity:   item.tierMinQuantity,
        designer_fee_factor: item.designerFeeFactor,
        platform_fee_rate:   item.platformFeeRate,
      }))
    );

    if (itemsErr) {
      // Kalemsiz sipariş kalmasın (tasarımcı kazancı/puan şartı order_items'a bağlı)
      console.error("Order items insert error:", itemsErr);
      await admin.from("orders").delete().eq("id", orderId);
      return NextResponse.json({ error: "Sipariş oluşturulamadı" }, { status: 500 });
    }

    // PayTR ödeme oturumu. Sepet satırları + kargo = payment_amount (kuruş, tamsayı).
    let token: string;
    try {
      token = await createPaytrToken(cfg, {
        userIp:      clientIp(req.headers),
        merchantOid: oid,
        email:       user.email ?? `${oid}@shapebazaar.com`,
        amountKurus: Math.round(grandTotal * 100),
        basket: [
          // PayTR sepetinde satır = [ad, birim fiyat, adet]; toplam payment_amount ile tutmalı → satır toplamı × 1 adet gönderilir
          ...items.map((i): [string, string, number] => [
            (i.quantity > 1 ? `${i.modelTitle.slice(0, 50)} x${i.quantity}` : i.modelTitle).slice(0, 60),
            i.itemTotal.toFixed(2),
            1,
          ]),
          ["Kargo", shipping.toFixed(2), 1],
        ],
        userName:    address.name,
        userAddress: [address.line1, address.district, address.city].filter(Boolean).join(" "),
        userPhone:   phone,
        okUrl:       `${SITE_URL}/${locale}/payment/success?orderId=${orderId}`,
        failUrl:     `${SITE_URL}/${locale}/payment/failed?orderId=${orderId}`,
        lang:        locale,
      });
    } catch (e) {
      console.error("[payment/init] PayTR token error:", e);
      await admin.from("orders").delete().eq("id", orderId); // ödeme başlatılamadı → bekleyen sipariş kalmasın
      return NextResponse.json({ error: "Ödeme başlatılamadı. Lütfen tekrar deneyin.", code: "PAYMENT_PROVIDER_ERROR" }, { status: 502 });
    }

    // İstemci bu adresi açar: web tam sayfa yönlendirir, mobil WebView'a yükler. Sonuç için güvenilir kaynak,
    // PayTR'ın sunucuya gönderdiği bildirimdir (/api/payment/callback); ok/fail sayfaları sadece kullanıcı arayüzüdür.
    return NextResponse.json({ paymentUrl: PAYTR_PAYMENT_URL + token, orderId });

  } catch (err) {
    console.error("Payment init error:", err);
    return NextResponse.json({ error: "Sunucu hatası" }, { status: 500 });
  }
}
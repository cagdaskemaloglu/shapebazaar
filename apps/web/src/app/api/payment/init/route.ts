import { NextRequest, NextResponse } from "next/server";
import { createRequestClient } from "@/lib/supabase/requestClient";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getPaytrConfig, createPaytrToken, orderIdToOid, clientIp, PAYTR_PAYMENT_URL,
} from "@/lib/paytr";
import { SITE_URL } from "@/lib/siteUrl";
import { PRICE_TOLERANCE_TL, normalizeTrPhone, parseBilling, parseLegalAcceptance } from "@shapebazaar/shared";
import { quoteCart } from "@/lib/planning";

export async function POST(req: NextRequest) {
  try {
    const { supabase, user } = await createRequestClient(req);
    if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const address = body?.address;

    // Teslimat adresi: ad, şehir ve adres zorunlu (web CartDrawer ve mobil sepetle aynı)
    const str = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
    if (!address || !str(address.name, 120) || !str(address.city, 80) || !str(address.line1, 300) ||
        (address.phone != null && (typeof address.phone !== "string" || address.phone.length > 32)) ||
        (address.district != null && (typeof address.district !== "string" || address.district.length > 80))) {
      return NextResponse.json({ error: "Teslimat adresi eksik veya geçersiz", code: "INVALID_ADDRESS" }, { status: 400 });
    }

    // Fatura: bireysel (varsayılan) ya da kurumsal (ünvan + VKN/TCKN kontrol basamağıyla + vergi dairesi)
    const billing = parseBilling(body?.billing);
    if (!billing.ok) {
      return NextResponse.json({ error: "Fatura bilgisi eksik veya geçersiz", code: "INVALID_BILLING", field: billing.field }, { status: 400 });
    }
    const bill = billing.value;

    // Mesafeli satış: ön bilgilendirme + sözleşme onayı ZORUNLU ve güncel sürümle (eski metinle onay → yeniden göster)
    const legal = parseLegalAcceptance(body?.legal);
    if (!legal.ok) {
      return NextResponse.json({ error: "Sözleşme onayı gerekiyor", code: legal.code }, { status: 400 });
    }

    const cfg = getPaytrConfig();
    if (!cfg) {
      console.error("[payment/init] PayTR yapılandırması eksik: PAYTR_MERCHANT_ID / PAYTR_MERCHANT_KEY / PAYTR_MERCHANT_SALT / PAYTR_TEST_MODE(0|1)");
      return NextResponse.json({ error: "Ödeme sistemi şu an kullanılamıyor", code: "PAYMENT_NOT_CONFIGURED" }, { status: 503 });
    }
    const locale: "tr" | "en" = body?.locale === "en" ? "en" : "tr";

    // ── FİYAT + PLAN: istemcinin gönderdiği tutarlara GÜVENME ─────────────────────────────
    // Tasarım ücreti ve ağırlık veritabanından okunur, tutar sunucuda yeniden hesaplanır (`quoteCart`; sepet ekranı
    // da aynısını `/api/cart/quote` ile gösterir). Teslim tarihli siparişte sepet yazıcı kapasitesine göre planlanır,
    // acil teslim farkı ve koli başına kargo eklenir; plan tutmuyorsa ödeme başlamaz.
    const rawDays = body?.deliveryDays;
    const deliveryDays = rawDays == null ? null : Number(rawDays);
    const adminForPricing = createAdminClient();
    const quote = await quoteCart(adminForPricing, body?.items, deliveryDays, address.city);
    if (!quote.ok) {
      return NextResponse.json(
        { error: quote.message, code: quote.code, earliestDeliveryDays: quote.earliestDeliveryDays ?? null },
        { status: quote.status },
      );
    }
    const priced = quote.priced;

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
      order_type:     quote.deliveryDays ? "scheduled" : "standard",
      delivery_days:  quote.deliveryDays,
      due_at:         quote.deliveryDays ? new Date(Date.now() + quote.deliveryDays * 86400000).toISOString() : null,
      rush_rate:      quote.rushRate,
      parcels:        quote.parcels,
      legal_version:     legal.version,
      legal_accepted_at: new Date().toISOString(),
      // Bireysel siparişte fatura kolonları yazılmaz (DB varsayılanı 'individual'): 020 uygulanmadan deploy edilse bile
      // normal ödemeler çalışır; yalnız kurumsal sipariş 020'ye ihtiyaç duyar.
      ...(bill.type === "corporate"
        ? { billing_type: "corporate", billing_company: bill.companyName, billing_tax_id: bill.taxId, billing_tax_office: bill.taxOffice }
        : {}),
    });

    if (orderErr) {
      console.error("Order insert error:", orderErr);
      return NextResponse.json({ error: "Sipariş oluşturulamadı" }, { status: 500 });
    }

    // Order items
    // Kalem kimlikleri önceden üretilir: plan (parti → kalem) eşlemesi ekleme sırasına bağlı kalmasın
    const itemIds = items.map(() => crypto.randomUUID());
    const { error: itemsErr } = await admin.from("order_items").insert(
      items.map((item, idx) => ({
        id:            itemIds[idx],
        order_id:      orderId,
        model_id:      item.modelId,
        model_title:   item.modelTitle,
        material:      item.material,
        color_name:    item.colorName,
        color_hex:     item.colorHex,
        scale_percent: parseFloat(item.scale) || 100, // "Özel" → NaN → 100
        infill:        item.infill,
        quantity:      item.quantity,
        discount_rate: item.discountRate,
        model_price:   item.designPrice, // adet başına (tasarımcı kazancının dayanağı)
        print_cost:    item.printCost,   // adet başına, adet indirimi uygulanmış
        item_total:    item.itemTotal,   // satır toplamı (birim × adet)
      }))
    );

    if (itemsErr) {
      // Kalemsiz sipariş kalmasın (tasarımcı kazancı/puan şartı order_items'a bağlı)
      console.error("Order items insert error:", itemsErr);
      await admin.from("orders").delete().eq("id", orderId);
      return NextResponse.json({ error: "Sipariş oluşturulamadı" }, { status: 500 });
    }

    // Teslim tarihli sipariş: ödeme anındaki plan (bildirim gelince partiler bu plana göre teklif edilir)
    if (quote.deliveryDays) {
      const plan = {
        deliveryDays: quote.deliveryDays,
        buyerCity: address.city,
        batches: quote.batches.map((b) => ({
          orderItemId: itemIds[b.lineIndex], printerId: b.printerId, quantity: b.quantity, plates: b.plates, shipByDay: b.shipByDay,
        })),
      };
      const { error: planErr } = await admin.from("orders").update({ plan }).eq("id", orderId);
      if (planErr) {
        console.error("Order plan update error:", planErr);
        await admin.from("orders").delete().eq("id", orderId);
        return NextResponse.json({ error: "Sipariş oluşturulamadı" }, { status: 500 });
      }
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
          ...items.map((i): [string, string, number] => [i.modelTitle.slice(0, 60), i.unitTotal.toFixed(2), i.quantity]),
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
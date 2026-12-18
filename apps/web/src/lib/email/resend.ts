import { DISTANCE_SALES_PATH, formatTRY } from "@shapebazaar/shared";
import { Resend } from "resend";
import { escapeHtml } from "@/lib/html";

const resend = new Resend(process.env.RESEND_API_KEY ?? "re_placeholder");
const FROM   = "ShapeBazaar <noreply@shapebazaar.com>";
/** Konu satırı düz metin: satır sonları atılır, uzunluk sınırlanır */
const subj = (s: string) => s.replace(/[\r\n]+/g, " ").slice(0, 200);

export async function sendOrderConfirmation({
  to, buyerName, modelTitle, orderId, totalAmount, locale = "tr", legalVersion = null,
}: {
  to: string; buyerName: string; modelTitle: string;
  orderId: string; totalAmount: number; locale?: string;
  /** Siparişte onaylanan mesafeli satış metninin sürümü (023); e-posta sözleşmenin kalıcı kopyasına bağlantı verir */
  legalVersion?: string | null;
}) {
  const isTR = locale === "tr";
  const trackingUrl = `https://shapebazaar.com/${locale}/orders/${orderId}`;
  return resend.emails.send({
    from: FROM, to,
    subject: subj(isTR ? `Siparişiniz alındı — ${modelTitle}` : `Order confirmed — ${modelTitle}`),
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
        <h1 style="font-size:22px;font-weight:500;color:#0F172A;margin-bottom:8px">${isTR ? "Siparişiniz alındı! ✓" : "Order confirmed! ✓"}</h1>
        <p style="color:#475569;font-size:14px;line-height:1.6">${isTR ? `Merhaba ${escapeHtml(buyerName)},` : `Hello ${escapeHtml(buyerName)},`}</p>
        <p style="color:#475569;font-size:14px;line-height:1.6">
          <strong>${escapeHtml(modelTitle)}</strong> ${isTR ? "siparişiniz başarıyla alındı ve baskı kuyruğuna eklendi." : "has been received and added to the print queue."}
        </p>
        <div style="background:#F8FAFC;border-radius:12px;padding:16px;margin:24px 0">
          <div style="display:flex;justify-content:space-between;margin-bottom:8px">
            <span style="color:#64748B;font-size:13px">${isTR ? "Sipariş No" : "Order No"}</span>
            <span style="font-size:13px;font-family:monospace">#${orderId.slice(0,8).toUpperCase()}</span>
          </div>
          <div style="display:flex;justify-content:space-between">
            <span style="color:#64748B;font-size:13px">${isTR ? "Toplam" : "Total"}</span>
            <span style="font-size:13px;font-weight:500;color:#FF6B35">${formatTRY(totalAmount, isTR ? "tr" : "en")}</span>
          </div>
        </div>
        <a href="${trackingUrl}" style="display:inline-block;margin-top:16px;background:#FF6B35;color:#fff;padding:10px 20px;border-radius:10px;text-decoration:none;font-size:13px;font-weight:500">
          ${isTR ? "Siparişimi Takip Et →" : "Track My Order →"}
        </a>
        ${legalVersion ? `
        <p style="color:#64748B;font-size:12px;line-height:1.6;margin-top:28px">
          ${isTR
            ? `Siparişiniz, onayladığınız Ön Bilgilendirme Formu ve Mesafeli Satış Sözleşmesi (sürüm ${escapeHtml(legalVersion)}) kapsamında kurulmuştur.`
            : `Your order was placed under the Pre-Information Form and Distance Sales Agreement you accepted (version ${escapeHtml(legalVersion)}).`}
          <a href="https://shapebazaar.com/${locale}${DISTANCE_SALES_PATH}" style="color:#FF6B35">${isTR ? "Metni görüntüle" : "View the text"}</a>
        </p>` : ""}
        <p style="color:#94A3B8;font-size:12px;margin-top:32px">ShapeBazaar · shapebazaar.com</p>
      </div>
    `,
  });
}

export async function sendShippingNotification({
  to, buyerName, modelTitle, orderId, trackingNumber, cargoCompany, locale = "tr",
}: {
  to: string; buyerName: string; modelTitle: string; orderId: string;
  trackingNumber: string; cargoCompany?: string; locale?: string;
}) {
  const isTR = locale === "tr";
  const trackingUrl = `https://shapebazaar.com/${locale}/orders/${orderId}`;
  return resend.emails.send({
    from: FROM, to,
    subject: subj(isTR ? `Siparişiniz kargoya verildi — ${modelTitle}` : `Your order has been shipped — ${modelTitle}`),
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
        <h1 style="font-size:22px;font-weight:500;color:#0F172A;margin-bottom:8px">${isTR ? "Siparişiniz yola çıktı! 🚚" : "Your order is on the way! 🚚"}</h1>
        <p style="color:#475569;font-size:14px">${isTR ? `Merhaba ${escapeHtml(buyerName)},` : `Hello ${escapeHtml(buyerName)},`}</p>
        <p style="color:#475569;font-size:14px;line-height:1.6">
          <strong>${escapeHtml(modelTitle)}</strong> ${isTR ? "siparişiniz kargoya verildi." : "has been shipped."}
        </p>
        <div style="background:#F8FAFC;border-radius:12px;padding:16px;margin:24px 0">
          ${cargoCompany ? `<div style="display:flex;justify-content:space-between;margin-bottom:8px"><span style="color:#64748B;font-size:13px">${isTR ? "Kargo Firması" : "Carrier"}</span><span style="font-size:13px">${escapeHtml(cargoCompany)}</span></div>` : ""}
          <div style="display:flex;justify-content:space-between">
            <span style="color:#64748B;font-size:13px">${isTR ? "Takip Numarası" : "Tracking Number"}</span>
            <span style="font-size:13px;font-family:monospace;font-weight:500">${escapeHtml(trackingNumber)}</span>
          </div>
        </div>
        <p style="color:#475569;font-size:14px">${isTR ? "Tahmini teslimat süresi 3–5 iş günüdür." : "Estimated delivery: 3–5 business days."}</p>
        <a href="${trackingUrl}" style="display:inline-block;margin-top:16px;background:#FF6B35;color:#fff;padding:10px 20px;border-radius:10px;text-decoration:none;font-size:13px;font-weight:500">
          ${isTR ? "Siparişimi Takip Et →" : "Track My Order →"}
        </a>
        <p style="color:#94A3B8;font-size:12px;margin-top:32px">ShapeBazaar · shapebazaar.com</p>
      </div>
    `,
  });
}

export async function sendPartnerApproval({
  to, name, locale = "tr",
}: {
  to: string; name: string; locale?: string;
}) {
  const isTR = locale === "tr";
  const partnerUrl = `https://shapebazaar.com/${locale}/partner`;
  return resend.emails.send({
    from: FROM, to,
    subject: subj(isTR ? "Yazıcı Ortağı Başvurunuz Onaylandı!" : "Your Print Partner Application is Approved!"),
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
        <h1 style="font-size:22px;font-weight:500;color:#0F172A;margin-bottom:8px">${isTR ? `Tebrikler, ${escapeHtml(name)}! 🎉` : `Congratulations, ${escapeHtml(name)}! 🎉`}</h1>
        <p style="color:#475569;font-size:14px;line-height:1.6">
          ${isTR
            ? "ShapeBazaar yazıcı ortağı başvurunuz onaylandı. Artık sipariş havuzundan baskı alabilirsiniz."
            : "Your ShapeBazaar print partner application has been approved. You can now claim jobs from the order pool."}
        </p>
        <a href="${partnerUrl}" style="display:inline-block;margin-top:16px;background:#10B981;color:#fff;padding:10px 20px;border-radius:10px;text-decoration:none;font-size:13px;font-weight:500">
          ${isTR ? "Sipariş Havuzuna Git →" : "Go to Order Pool →"}
        </a>
        <p style="color:#94A3B8;font-size:12px;margin-top:32px">ShapeBazaar · shapebazaar.com</p>
      </div>
    `,
  });
}

export async function sendModelApproval({
  to, designerName, modelTitle, modelId, locale = "tr",
}: {
  to: string; designerName: string; modelTitle: string; modelId: string; locale?: string;
}) {
  const isTR = locale === "tr";
  const modelUrl = `https://shapebazaar.com/${locale}/models/${modelId}`;
  return resend.emails.send({
    from: FROM, to,
    subject: subj(isTR ? `Modeliniz yayınlandı — ${modelTitle}` : `Your model is live — ${modelTitle}`),
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
        <h1 style="font-size:22px;font-weight:500;color:#0F172A;margin-bottom:8px">${isTR ? "Modeliniz yayında! ✓" : "Your model is live! ✓"}</h1>
        <p style="color:#475569;font-size:14px">${isTR ? `Merhaba ${escapeHtml(designerName)},` : `Hello ${escapeHtml(designerName)},`}</p>
        <p style="color:#475569;font-size:14px;line-height:1.6">
          ${isTR
            ? `<strong>${escapeHtml(modelTitle)}</strong> modeliniz incelendi ve ShapeBazaar'da yayınlandı.`
            : `<strong>${escapeHtml(modelTitle)}</strong> has been reviewed and published on ShapeBazaar.`}
        </p>
        <a href="${modelUrl}" style="display:inline-block;margin-top:16px;background:#FF6B35;color:#fff;padding:10px 20px;border-radius:10px;text-decoration:none;font-size:13px;font-weight:500">
          ${isTR ? "Modeli Görüntüle →" : "View Model →"}
        </a>
        <p style="color:#94A3B8;font-size:12px;margin-top:32px">ShapeBazaar · shapebazaar.com</p>
      </div>
    `,
  });
}




/** Teslim tarihli siparişin bir partisi yazıcıya teklif edildi (ödeme anında ya da yeniden atamada). */
export async function sendPrintOffer({
  to, printerName, modelTitle, quantity, city, expiresAt, shipBy, locale = "tr",
}: {
  to: string; printerName: string; modelTitle: string; quantity: number;
  city: string | null; expiresAt: string; shipBy: string | null; locale?: string;
}) {
  const isTR = locale === "tr";
  const partnerUrl = `https://shapebazaar.com/${locale}/partner`;
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString(isTR ? "tr-TR" : "en-GB", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const row = (label: string, value: string) =>
    `<div style="display:flex;justify-content:space-between;margin-bottom:8px"><span style="color:#64748B;font-size:13px">${label}</span><span style="font-size:13px">${value}</span></div>`;
  return resend.emails.send({
    from: FROM, to,
    subject: subj(isTR ? `Yeni baskı teklifi — ${modelTitle} ×${quantity}` : `New print offer — ${modelTitle} ×${quantity}`),
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
        <h1 style="font-size:22px;font-weight:500;color:#0F172A;margin-bottom:8px">${isTR ? "Size bir baskı işi teklif edildi" : "You have a new print offer"}</h1>
        <p style="color:#475569;font-size:14px">${isTR ? `Merhaba ${escapeHtml(printerName)},` : `Hello ${escapeHtml(printerName)},`}</p>
        <p style="color:#475569;font-size:14px;line-height:1.6">
          ${isTR
            ? "Makinelerinize ve kapasitenize göre aşağıdaki parti size ayrıldı. Süre dolmadan kabul etmezseniz başka bir yazıcıya geçer."
            : "Based on your machines and capacity, this batch was reserved for you. If you don't accept before it expires, it moves to another printer."}
        </p>
        <div style="background:#F8FAFC;border-radius:12px;padding:16px;margin:24px 0">
          ${row(isTR ? "Ürün" : "Item", `<strong>${escapeHtml(modelTitle)}</strong> ×${quantity}`)}
          ${city ? row(isTR ? "Teslimat ili" : "Delivery city", escapeHtml(city)) : ""}
          ${shipBy ? row(isTR ? "Kargoya son gün" : "Ship by", fmt(shipBy)) : ""}
          ${row(isTR ? "Kabul için son" : "Accept by", `<strong style="color:#FF6B35">${fmt(expiresAt)}</strong>`)}
        </div>
        <a href="${partnerUrl}" style="display:inline-block;margin-top:8px;background:#FF6B35;color:#fff;padding:10px 20px;border-radius:10px;text-decoration:none;font-size:13px;font-weight:500">
          ${isTR ? "Teklifi Gör →" : "View Offer →"}
        </a>
        <p style="color:#94A3B8;font-size:12px;margin-top:32px">ShapeBazaar · shapebazaar.com</p>
      </div>
    `,
  });
}

/** Gecikme bildirimi (ön bilgilendirme 5. madde): sipariş vaat edilen sürede kargoya verilemedi; iptal hakkı */
export async function sendOrderDelayNotice({
  to, buyerName, orderId, locale = "tr",
}: { to: string; buyerName: string; orderId: string; locale?: string }) {
  const isTR = locale === "tr";
  const shortId = orderId.slice(0, 8).toUpperCase();
  const url = `https://shapebazaar.com/${locale}/orders/${orderId}`;
  return resend.emails.send({
    from: FROM, to,
    subject: subj(isTR ? `Siparişiniz gecikiyor — #${shortId}` : `Your order is delayed — #${shortId}`),
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
        <h1 style="font-size:20px;font-weight:500;color:#0F172A;margin-bottom:8px">${isTR ? "Siparişiniz gecikiyor" : "Your order is delayed"}</h1>
        <p style="color:#475569;font-size:14px;line-height:1.6">${isTR ? `Merhaba ${escapeHtml(buyerName)},` : `Hello ${escapeHtml(buyerName)},`}</p>
        <p style="color:#475569;font-size:14px;line-height:1.6">
          ${isTR
            ? `#${shortId} numaralı siparişiniz vaat ettiğimiz sürede kargoya verilemedi. Üretimi hızlandırmak için yazıcı ortağımızla çalışıyoruz. Beklemek istemezseniz bu e-postayı yanıtlayarak ya da hello@shapebazaar.com adresine yazarak siparişi iptal edebilirsiniz; ödemeniz en geç 14 gün içinde iade edilir.`
            : `Order #${shortId} could not be shipped within the promised time. We are working with our print partner to speed up production. If you prefer not to wait, you can cancel the order by replying to this e-mail or writing to hello@shapebazaar.com; your payment will be refunded within 14 days at the latest.`}
        </p>
        <a href="${url}" style="display:inline-block;margin-top:16px;background:#FF6B35;color:#fff;padding:10px 20px;border-radius:10px;text-decoration:none;font-size:13px;font-weight:500">
          ${isTR ? "Siparişi görüntüle →" : "View order →"}
        </a>
        <p style="color:#94A3B8;font-size:12px;margin-top:32px">ShapeBazaar · shapebazaar.com</p>
      </div>
    `,
    replyTo: "hello@shapebazaar.com",
  });
}

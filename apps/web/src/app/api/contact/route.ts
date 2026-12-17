import { Resend } from "resend";
import { NextRequest, NextResponse } from "next/server";
import { escapeHtml } from "@/lib/html";
import { clientIp, rateLimit } from "@/lib/rateLimit";


const LIMITS = { name: 100, email: 200, phone: 40, subject: 200, message: 5000 } as const;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function field(body: Record<string, unknown>, key: keyof typeof LIMITS): string {
  const v = body[key];
  return typeof v === "string" ? v.trim() : "";
}

/**
 * İletişim formu → yalnız ekibe (hello@) e-posta.
 * Güvenlik: kullanıcıya otomatik yanıt GÖNDERİLMEZ (aksi halde form, bizim alan adımızdan herhangi bir
 * adrese, içeriğini saldırganın yazdığı e-posta göndermek için kullanılabiliyordu). Girdi HTML'e kaçışlanarak
 * gömülür, uzunluk sınırlıdır, gizli "website" alanı (bal küpü) doluysa sessizce yok sayılır, IP başına oran sınırı vardır.
 * Hata yanıtları `code` taşır; arayüz kendi çevirisini gösterir.
 */
export async function POST(request: NextRequest) {
  if (!rateLimit(`contact:${clientIp(request)}`, 5, 10 * 60_000)) {
    return NextResponse.json({ code: "RATE_LIMITED" }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ code: "INVALID" }, { status: 400 });

  // Bal küpü: gerçek kullanıcı bu gizli alanı görmez; bot doldurur. Başarılı gibi dön, e-posta atma.
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return NextResponse.json({ success: true });
  }

  const name = field(body, "name");
  const email = field(body, "email");
  const phone = field(body, "phone");
  const subject = field(body, "subject");
  const message = field(body, "message");

  if (!name || !email || !subject || !message) return NextResponse.json({ code: "MISSING_FIELDS" }, { status: 400 });
  if (!EMAIL_RE.test(email)) return NextResponse.json({ code: "INVALID_EMAIL" }, { status: 400 });
  for (const [k, v] of Object.entries({ name, email, phone, subject, message })) {
    if (v.length > LIMITS[k as keyof typeof LIMITS]) return NextResponse.json({ code: "TOO_LONG" }, { status: 400 });
  }

  if (!process.env.RESEND_API_KEY) {
    console.error("[contact] RESEND_API_KEY tanımlı değil");
    return NextResponse.json({ code: "SEND_FAILED" }, { status: 503 });
  }

  try {
    // İstek anında oluşturulur: modül yüklenirken anahtar istemek, anahtarsız ortamda (CI) derlemeyi kırıyordu.
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: "noreply@shapebazaar.com",
      to: "hello@shapebazaar.com",
      replyTo: email,
      // Konu satırında satır sonu olmasın (başlık enjeksiyonu)
      subject: `İletişim formu: ${subject.replace(/[\r\n]+/g, " ").slice(0, 150)}`,
      html: `
        <h2>İletişim formu</h2>
        <p><strong>Ad:</strong> ${escapeHtml(name)}</p>
        <p><strong>E-posta:</strong> ${escapeHtml(email)}</p>
        ${phone ? `<p><strong>Telefon:</strong> ${escapeHtml(phone)}</p>` : ""}
        <p><strong>Konu:</strong> ${escapeHtml(subject)}</p>
        <hr />
        <p>${escapeHtml(message).replace(/\n/g, "<br />")}</p>
      `,
    });
    if (error) {
      console.error("[contact] e-posta gönderilemedi:", error);
      return NextResponse.json({ code: "SEND_FAILED" }, { status: 502 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[contact] beklenmeyen hata:", err);
    return NextResponse.json({ code: "SEND_FAILED" }, { status: 500 });
  }
}

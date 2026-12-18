import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { escapeHtml } from "@/lib/html";
import { validateTakedown } from "@/lib/takedown";

/**
 * Hak sahibinin telif/marka/yasaklı ürün bildirimi (giriş gerekmez). Kayıt yalnız service-role ile yazılır (019:
 * takedown_requests kullanıcılara kapalı). Oran sınırı + bal küpü; ekibe e-posta bildirimi en iyi çaba.
 * Model yayından admin kararıyla iner (/api/admin/takedowns → resolve_takedown()).
 */
export async function POST(req: NextRequest) {
  if (!rateLimit(`takedown:${clientIp(req)}`, 5, 60 * 60_000)) {
    return NextResponse.json({ code: "RATE_LIMITED" }, { status: 429 });
  }
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (body && typeof body.website === "string" && body.website.trim() !== "") {
    return NextResponse.json({ ok: true }); // bal küpü
  }

  const v = validateTakedown(body);
  if (!v.ok) return NextResponse.json({ code: v.code }, { status: 400 });
  const t = v.value;

  const admin = createAdminClient();
  const { data: model } = await admin.from("models").select("id, title, designer_id").eq("id", t.modelId).maybeSingle();
  if (!model) return NextResponse.json({ code: "INVALID_MODEL" }, { status: 400 });

  const { data: row, error } = await admin
    .from("takedown_requests")
    .insert({
      model_id: model.id, model_title: model.title, designer_id: model.designer_id,
      reporter_name: t.reporterName, reporter_email: t.reporterEmail, reporter_role: t.reporterRole,
      reason: t.reason, original_url: t.originalUrl, description: t.description, sworn: true,
    })
    .select("id")
    .single();
  if (error || !row) {
    console.error("[takedown] kayıt yazılamadı:", error);
    return NextResponse.json({ code: "SAVE_FAILED" }, { status: 500 });
  }

  if (process.env.RESEND_API_KEY) {
    try {
      await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: "noreply@shapebazaar.com",
        to: "hello@shapebazaar.com",
        replyTo: t.reporterEmail,
        subject: `Şikâyet bildirimi (${t.reason}): ${String(model.title ?? "").replace(/[\r\n]+/g, " ").slice(0, 120)}`,
        html: `
          <h2>Yeni şikâyet bildirimi</h2>
          <p><strong>Model:</strong> ${escapeHtml(String(model.title ?? ""))} (${model.id})</p>
          <p><strong>Neden:</strong> ${escapeHtml(t.reason)} · <strong>Bildiren:</strong> ${escapeHtml(t.reporterName)} (${escapeHtml(t.reporterRole)})</p>
          ${t.originalUrl ? `<p><strong>Özgün eser:</strong> ${escapeHtml(t.originalUrl)}</p>` : ""}
          <hr /><p>${escapeHtml(t.description).replace(/\n/g, "<br />")}</p>
          <p>Admin paneli › Şikâyetler sekmesinden karar verin.</p>
        `,
      });
    } catch (e) {
      console.error("[takedown] e-posta gönderilemedi:", e);
    }
  }

  return NextResponse.json({ ok: true, id: row.id });
}

import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { isCronRequest } from "@/lib/cronAuth";
import { lateReason, type LateReason } from "@/lib/delays";
import { sendOrderDelayNotice } from "@/lib/email/resend";

/**
 * Günlük cron: geciken siparişleri bulur (`lib/delays.ts`).
 * - Alıcıya BİR KEZ bilgi + iptal hakkı e-postası (`delay_notified_at` koşullu güncellemeyle tekil, 025).
 * - Gecikme varsa admine özet e-posta (hello@).
 */
export async function GET(req: NextRequest) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();

  const { data: orders, error } = await admin
    .from("orders")
    .select("id, buyer_id, status, order_type, paid_at, due_at, recipient_name, delay_notified_at")
    .in("status", ["paid", "in_print"])
    .not("paid_at", "is", null)
    .order("paid_at", { ascending: true })
    .limit(500);
  if (error) {
    console.error("[cron/delay-monitor] siparişler okunamadı:", error);
    return NextResponse.json({ error: "load failed" }, { status: 500 });
  }
  if (!orders?.length) return NextResponse.json({ ok: true, late: 0, notified: 0 });

  const { data: jobs } = await admin
    .from("print_jobs")
    .select("order_id, status, ship_by")
    .in("order_id", orders.map((o) => o.id));
  const jobsOf = new Map<string, { status: string; ship_by: string | null }[]>();
  for (const j of jobs ?? []) jobsOf.set(j.order_id, [...(jobsOf.get(j.order_id) ?? []), j]);

  const late: { id: string; reason: LateReason; notifiedBefore: boolean }[] = [];
  let notified = 0;
  for (const o of orders) {
    const reason = lateReason(o, jobsOf.get(o.id) ?? []);
    if (!reason) continue;
    late.push({ id: o.id, reason, notifiedBefore: !!o.delay_notified_at });
    if (o.delay_notified_at) continue;

    // Önce işaretle (yalnız NULL iken): tekrar çalışma ya da eşzamanlı çağrı ikinci e-postayı göndermez
    const { data: marked } = await admin
      .from("orders")
      .update({ delay_notified_at: new Date().toISOString() })
      .eq("id", o.id)
      .is("delay_notified_at", null)
      .select("id");
    if (!marked?.length) continue;

    const [{ data: authUser }, { data: profile }] = await Promise.all([
      admin.auth.admin.getUserById(o.buyer_id),
      admin.from("profiles").select("region").eq("id", o.buyer_id).maybeSingle(),
    ]);
    const locale = (profile?.region ?? "TR") === "TR" ? "tr" : "en";
    const email = authUser?.user?.email;
    if (!email) continue;
    try {
      await sendOrderDelayNotice({ to: email, buyerName: o.recipient_name ?? (locale === "tr" ? "Müşteri" : "Customer"), orderId: o.id, locale });
      notified++;
    } catch (e) {
      console.error("[cron/delay-monitor] alıcı e-postası gönderilemedi:", o.id, e);
    }
  }

  if (late.length && process.env.RESEND_API_KEY) {
    try {
      const rows = late.map((l) => `<li>#${l.id.slice(0, 8).toUpperCase()} — ${l.reason}${l.notifiedBefore ? "" : " (alıcıya bugün bildirildi)"}</li>`).join("");
      await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: "noreply@shapebazaar.com",
        to: "hello@shapebazaar.com",
        subject: `Geciken siparişler: ${late.length}`,
        html: `<h2>Geciken siparişler (${late.length})</h2><ul>${rows}</ul><p>Yazıcıyla iletişime geçin; alıcı iptal isterse admin › Siparişler'den iade edin.</p>`,
      });
    } catch (e) {
      console.error("[cron/delay-monitor] admin özeti gönderilemedi:", e);
    }
  }
  return NextResponse.json({ ok: true, late: late.length, notified });
}

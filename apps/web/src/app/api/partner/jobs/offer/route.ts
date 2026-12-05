import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { reassignOffer } from "@/lib/offers";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Yazıcı ortağı kendisine teklif edilen partiyi KABUL eder ya da REDDEDER (teslim tarihli siparişler).
 *  - accept: iş 'claimed' olur, süre = partinin en geç kargo zamanı (`ship_by`).
 *  - decline: parti başka yazıcıya teklif edilir ya da havuza düşer (`reassignOffer`).
 * Yalnız sunucuda (service-role): yazıcı RLS ile 'offered' işi güncelleyemez. Geçişler koşullu → çift tıklama güvenli.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const jobId = body?.jobId;
  const action = body?.action;
  if (typeof jobId !== "string" || !UUID_RE.test(jobId) || (action !== "accept" && action !== "decline")) {
    return NextResponse.json({ error: "Geçersiz istek" }, { status: 400 });
  }

  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: "Giriş yapmanız gerekiyor" }, { status: 401 });

  const admin = createAdminClient();
  const { data: me } = await admin.from("profiles").select("is_partner_approved").eq("id", user.id).single();
  if (!me?.is_partner_approved) return NextResponse.json({ error: "Yazıcı ortağı yetkisi gerekiyor" }, { status: 403 });

  const { data: job } = await admin
    .from("print_jobs")
    .select("id, order_id, order_item_id, quantity, status, offered_to, offer_expires_at, declined_by, ship_by")
    .eq("id", jobId)
    .single();
  if (!job || job.status !== "offered" || job.offered_to !== user.id) {
    return NextResponse.json({ error: "Bu teklif size ait değil ya da artık geçerli değil", code: "OFFER_GONE" }, { status: 409 });
  }
  const expired = job.offer_expires_at && new Date(job.offer_expires_at).getTime() < Date.now();

  if (action === "decline" || expired) {
    const result = await reassignOffer(admin, job);
    if (expired) return NextResponse.json({ error: "Teklifin süresi doldu", code: "OFFER_EXPIRED", result }, { status: 410 });
    return NextResponse.json({ ok: true, result });
  }

  const now = new Date();
  const { data: updated, error } = await admin
    .from("print_jobs")
    .update({
      status: "claimed", printer_id: user.id, claimed_at: now.toISOString(),
      deadline: job.ship_by ?? new Date(now.getTime() + 2 * 86400_000).toISOString(),
      offered_to: null, offer_expires_at: null,
    })
    .eq("id", jobId)
    .eq("status", "offered")
    .eq("offered_to", user.id)
    .select("id");
  if (error) {
    console.error("[partner/jobs/offer] accept error:", error);
    return NextResponse.json({ error: "Kabul edilemedi" }, { status: 500 });
  }
  if (!updated?.length) return NextResponse.json({ error: "Teklif artık geçerli değil", code: "OFFER_GONE" }, { status: 409 });
  return NextResponse.json({ ok: true });
}

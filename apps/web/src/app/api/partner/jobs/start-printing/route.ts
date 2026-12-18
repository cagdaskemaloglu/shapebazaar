import { NextRequest, NextResponse } from "next/server";
import { PRINT_JOB_CLAIM_HOURS, readJobId, requireApprovedPartner } from "@/lib/partnerJobs";

/**
 * Yazıcı ortağı üstlendiği işi BASKIYA ALIR (claimed → printing) ve süre sunucuda yeniden hesaplanır.
 *
 * Eskiden tarayıcı `deadline`'ı kendisi yazıyordu (istediği tarihe uzatabilirdi). Artık:
 *  - yalnız işin sahibi, yalnız `claimed` durumundan; üstlenme süresi dolmuşsa reddedilir (iş havuza dönecek);
 *  - yeni süre = şimdi + 48 saat; parti işinde (teslim tarihli sipariş) partinin `ship_by`'ı daha geçse o
 *    (sunucunun yazdığı değer) kullanılır — 48 saat, planlanmış kargo tarihinden önce işi sıfırlamasın.
 * Güncelleme durum + sahip koşullu → çift tıklama / eşzamanlı istek güvenli.
 */
export async function POST(req: NextRequest) {
  const jobId = await readJobId(req);
  if (!jobId) return NextResponse.json({ error: "Geçersiz istek" }, { status: 400 });

  const ctx = await requireApprovedPartner(req);
  if (ctx instanceof NextResponse) return ctx;
  const { admin, userId } = ctx;

  const { data: job, error: findErr } = await admin
    .from("print_jobs")
    .select("id, status, printer_id, deadline, ship_by")
    .eq("id", jobId)
    .maybeSingle();
  if (findErr) {
    console.error("[partner/jobs/start-printing] find error:", findErr);
    return NextResponse.json({ error: "İş okunamadı" }, { status: 500 });
  }
  if (!job || job.printer_id !== userId) {
    return NextResponse.json({ error: "Bu iş size ait değil" }, { status: 403 });
  }
  if (job.status !== "claimed") {
    return NextResponse.json({ error: "Bu iş baskıya alınamaz", code: "INVALID_STATUS" }, { status: 409 });
  }
  const nowMs = Date.now();
  if (job.deadline && new Date(job.deadline).getTime() <= nowMs) {
    return NextResponse.json({ error: "Üstlenme süresi doldu", code: "CLAIM_EXPIRED" }, { status: 409 });
  }

  const base = nowMs + PRINT_JOB_CLAIM_HOURS * 3600_000;
  const shipBy = job.ship_by ? new Date(job.ship_by).getTime() : NaN;
  const deadline = new Date(Number.isFinite(shipBy) ? Math.max(base, shipBy) : base).toISOString();

  const { data: updated, error } = await admin
    .from("print_jobs")
    .update({ status: "printing", deadline })
    .eq("id", jobId)
    .eq("status", "claimed")
    .eq("printer_id", userId)
    .select("id, status, deadline");
  if (error) {
    console.error("[partner/jobs/start-printing] update error:", error);
    return NextResponse.json({ error: "İş güncellenemedi" }, { status: 500 });
  }
  if (!updated?.length) {
    return NextResponse.json({ error: "Bu iş baskıya alınamaz", code: "INVALID_STATUS" }, { status: 409 });
  }
  return NextResponse.json({ ok: true, job: updated[0] });
}

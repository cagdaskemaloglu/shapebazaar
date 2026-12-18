import { NextRequest, NextResponse } from "next/server";
import { PRINT_JOB_CLAIM_HOURS, readJobId, requireApprovedPartner } from "@/lib/partnerJobs";

/**
 * Yazıcı ortağı havuzdaki (available) bir işi ÜSTLENİR.
 *
 * Neden sunucuda: eskiden tarayıcı `print_jobs`'u kendi güncelliyordu ve `deadline`'ı istemci hesaplıyordu.
 * Doğrudan PostgREST çağrısıyla süre bir yıl sonraya yazılabiliyor (iş hiç havuza dönmüyor) ve başka bölgenin
 * işi üstlenilebiliyordu. Artık: onaylı yazıcı + iş `available` + iş bölgesi = yazıcı bölgesi; `claimed_at` ve
 * `deadline` burada hesaplanır. Güncelleme `status='available'` koşuluyla yapılır → iki yazıcı aynı anda
 * basarsa yalnız biri kazanır, diğeri 409 alır. Migration 021 tarayıcının UPDATE yetkisini kaldırır.
 */
export async function POST(req: NextRequest) {
  const jobId = await readJobId(req);
  if (!jobId) return NextResponse.json({ error: "Geçersiz istek" }, { status: 400 });

  const ctx = await requireApprovedPartner(req);
  if (ctx instanceof NextResponse) return ctx;
  const { admin, userId, region } = ctx;

  const { data: job, error: findErr } = await admin
    .from("print_jobs")
    .select("id, status, region, order:orders(status)")
    .eq("id", jobId)
    .maybeSingle();
  if (findErr) {
    console.error("[partner/jobs/claim] find error:", findErr);
    return NextResponse.json({ error: "İş okunamadı" }, { status: 500 });
  }
  if (!job) return NextResponse.json({ error: "İş bulunamadı" }, { status: 404 });

  // Havuz listesi yalnız yazıcının bölgesindeki işleri gösterir; doğrudan çağrıda da aynı kural
  if ((job.region ?? "TR") !== region) {
    return NextResponse.json({ error: "Bu iş sizin bölgenizde değil", code: "REGION_MISMATCH" }, { status: 403 });
  }
  if (job.status !== "available") {
    return NextResponse.json({ error: "Bu iş artık havuzda değil", code: "JOB_TAKEN" }, { status: 409 });
  }
  const order = Array.isArray(job.order) ? job.order[0] : job.order;
  if (order && ["cancelled", "refunded"].includes(order.status)) {
    return NextResponse.json({ error: "Sipariş iptal edilmiş", code: "ORDER_CLOSED" }, { status: 409 });
  }

  const now = new Date();
  const { data: claimed, error } = await admin
    .from("print_jobs")
    .update({
      status:     "claimed",
      printer_id: userId,
      claimed_at: now.toISOString(),
      deadline:   new Date(now.getTime() + PRINT_JOB_CLAIM_HOURS * 3600_000).toISOString(),
    })
    .eq("id", jobId)
    .eq("status", "available")
    .select("id, status, claimed_at, deadline");
  if (error) {
    console.error("[partner/jobs/claim] update error:", error);
    return NextResponse.json({ error: "İş üstlenilemedi" }, { status: 500 });
  }
  if (!claimed?.length) {
    return NextResponse.json({ error: "Bu iş az önce başka bir yazıcı tarafından alındı", code: "JOB_TAKEN" }, { status: 409 });
  }
  return NextResponse.json({ ok: true, job: claimed[0] });
}

import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createRequestClient } from "@/lib/supabase/requestClient";
import { createAdminClient } from "@/lib/supabase/admin";

/** Üstlenilen işin kargoya kadar süresi; "Baskıya Al" da süreyi bu kadar uzatır (sunucu belirler, istemci değil). */
export const PRINT_JOB_CLAIM_HOURS = 48;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PartnerContext = { admin: SupabaseClient; userId: string; region: string };

/**
 * Yazıcı işi route'ları için ortak kimlik + yetki: oturum (cookie ya da Bearer) ve ONAYLI yazıcı ortağı.
 * Bölge, panelin havuz listesiyle (`partner/jobs/list`) aynı kuralla okunur: boşsa "TR".
 * Başarısızsa hazır bir hata yanıtı döner.
 */
export async function requireApprovedPartner(req: NextRequest): Promise<PartnerContext | NextResponse> {
  const { user } = await createRequestClient(req);
  if (!user) return NextResponse.json({ error: "Giriş yapmanız gerekiyor" }, { status: 401 });

  const admin = createAdminClient();
  const { data: me } = await admin
    .from("profiles")
    .select("is_partner_approved, region")
    .eq("id", user.id)
    .single();
  if (!me?.is_partner_approved) {
    return NextResponse.json({ error: "Yazıcı ortağı yetkisi gerekiyor", code: "NOT_PARTNER" }, { status: 403 });
  }
  return { admin, userId: user.id, region: me.region ?? "TR" };
}

/** İstek gövdesinden `jobId` (UUID) okur; geçersizse null. */
export async function readJobId(req: NextRequest): Promise<string | null> {
  const body = await req.json().catch(() => null);
  const jobId = body?.jobId;
  return typeof jobId === "string" && UUID_RE.test(jobId) ? jobId : null;
}

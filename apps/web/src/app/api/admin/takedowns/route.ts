import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminGuard";
import { createAdminClient } from "@/lib/supabase/admin";

/** Admin şikâyet kuyruğu: açıklar + son kapananlar; tasarımcı başına kaldırılmış şikâyet sayısı (tekrar ihlal). */
export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  const admin = createAdminClient();

  const { data: rows, error } = await admin
    .from("takedown_requests")
    .select("id, model_id, model_title, designer_id, reporter_name, reporter_email, reporter_role, reason, original_url, description, status, admin_note, created_at, resolved_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    console.error("[admin/takedowns] okunamadı:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const designerIds = [...new Set((rows ?? []).map((r) => r.designer_id).filter(Boolean))] as string[];
  const strikes: Record<string, number> = {};
  const names: Record<string, string> = {};
  if (designerIds.length) {
    const [{ data: removed }, { data: designers }] = await Promise.all([
      admin.from("takedown_requests").select("designer_id").eq("status", "removed").in("designer_id", designerIds),
      admin.from("profiles").select("id, full_name, username").in("id", designerIds),
    ]);
    for (const r of removed ?? []) if (r.designer_id) strikes[r.designer_id] = (strikes[r.designer_id] ?? 0) + 1;
    for (const d of designers ?? []) names[d.id] = d.username ? `@${d.username}` : d.full_name ?? "—";
  }

  return NextResponse.json({
    takedowns: (rows ?? []).map((r) => ({
      ...r,
      designer_name: r.designer_id ? names[r.designer_id] ?? "—" : "—",
      designer_strikes: r.designer_id ? strikes[r.designer_id] ?? 0 : 0,
    })),
  });
}

/** Karar: { id, action: "remove" | "reject", note? } → resolve_takedown() (tek işlem; kaldırılırsa model yayından iner). */
export async function POST(req: NextRequest) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const body = (await req.json().catch(() => null)) as { id?: unknown; action?: unknown; note?: unknown } | null;
  if (typeof body?.id !== "string" || (body.action !== "remove" && body.action !== "reject")) {
    return NextResponse.json({ error: "id ve action (remove|reject) gerekli" }, { status: 400 });
  }
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 2000) || null : null;

  const { data, error } = await createAdminClient().rpc("resolve_takedown", {
    p_id: body.id, p_action: body.action, p_note: note, p_admin: guard.user.id,
  });
  if (error) {
    if (error.message?.includes("TAKEDOWN_NOT_OPEN")) {
      return NextResponse.json({ error: "Bu şikâyet zaten karara bağlanmış", code: "TAKEDOWN_NOT_OPEN" }, { status: 409 });
    }
    console.error("[admin/takedowns] karar yazılamadı:", error);
    return NextResponse.json({ error: "Kaydedilemedi" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, ...(data as object) });
}

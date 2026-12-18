import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { createFakeSupabase } from "@/test/fakeSupabase";

let fake: ReturnType<typeof createFakeSupabase>;
let isAdmin = true;
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake.client }));
vi.mock("@/lib/adminGuard", () => ({
  requireAdmin: async () => isAdmin
    ? { ok: true, user: { id: "admin-1" } }
    : { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) },
}));

const { GET, POST } = await import("./route");

const D1 = "11111111-1111-4111-8111-111111111111";
const D2 = "22222222-2222-4222-8222-222222222222";
const post = (body: unknown) => POST(new NextRequest("http://localhost/api/admin/disputes", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  isAdmin = true;
  fake = createFakeSupabase({
    order_disputes: [
      { id: D1, order_id: "o1", status: "resolved", photo_paths: [], created_at: "2026-12-10", resolved_at: "2026-12-11" },
      { id: D2, order_id: "o2", status: "open", photo_paths: ["o2/x/1.jpg"], created_at: "2026-12-01", resolved_at: null },
    ],
    orders: [{ id: "o1", status: "delivered", total_amount: 100 }, { id: "o2", status: "shipped", total_amount: 50 }],
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("admin sorun kuyruğu", () => {
  it("admin değilse 403, hiçbir şey değişmez", async () => {
    isAdmin = false;
    expect((await GET()).status).toBe(403);
    expect((await post({ id: D2, action: "resolved" })).status).toBe(403);
    expect(fake.tables.order_disputes[1].status).toBe("open");
  });

  it("liste: açıklar önce, sipariş özeti ve imzalı (süreli) fotoğraf adresi", async () => {
    const { disputes } = await (await GET()).json();
    expect(disputes.map((d: { id: string }) => d.id)).toEqual([D2, D1]);
    expect(disputes[0].order).toMatchObject({ status: "shipped" });
    expect(disputes[0].photos[0]).toMatch(/dispute-photos\/o2\/x\/1\.jpg\?ttl=600$/);
  });

  it("karar: açık bildirim kapanır, kapanış zamanı ve admin yazılır; kapanmış olan 409", async () => {
    expect((await post({ id: D2, action: "resolved", note: "Yeniden basılacak" })).status).toBe(200);
    expect(fake.tables.order_disputes[1]).toMatchObject({ status: "resolved", admin_note: "Yeniden basılacak", resolved_by: "admin-1" });
    expect(fake.tables.order_disputes[1].resolved_at).toBeTruthy();
    expect((await (await post({ id: D1, action: "rejected", note: "Haksız" })).json()).code).toBe("DISPUTE_NOT_OPEN");
  });

  it("geçersiz eylem 400; ret için not zorunlu", async () => {
    expect((await post({ id: D2, action: "refund" })).status).toBe(400);
    expect((await (await post({ id: D2, action: "rejected" })).json()).code).toBe("NOTE_REQUIRED");
    expect(fake.tables.order_disputes[1].status).toBe("open");
  });
});

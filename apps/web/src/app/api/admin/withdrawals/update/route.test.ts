import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { createFakeSupabase } from "@/test/fakeSupabase";

let fake: ReturnType<typeof createFakeSupabase>;
let isAdmin = true;

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake.client }));
vi.mock("@/lib/adminGuard", () => ({
  requireAdmin: async () => (isAdmin ? { ok: true } : { ok: false, response: NextResponse.json({ error: "x" }, { status: 403 }) }),
}));

const { POST } = await import("./route");
const call = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/admin/withdrawals/update", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  isAdmin = true;
  fake = createFakeSupabase({}, { rpc: { resolve_withdrawal: () => ({ data: { status: "paid" } }) } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("admin çekim kararı", () => {
  it("admin değilse 403", async () => {
    isAdmin = false;
    expect((await call({ id: "w1", status: "paid" })).status).toBe(403);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it("geçersiz durum 400", async () => {
    expect((await call({ id: "w1", status: "pending" })).status).toBe(400);
    expect((await call({ id: 5, status: "paid" })).status).toBe(400);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it("not yalnız redde iletilir", async () => {
    await call({ id: "w1", status: "paid", adminNote: "x" });
    await call({ id: "w1", status: "rejected", adminNote: "IBAN hatalı" });
    expect(fake.rpcCalls.map((c) => c.args)).toEqual([
      { rid: "w1", p_status: "paid", p_note: null },
      { rid: "w1", p_status: "rejected", p_note: "IBAN hatalı" },
    ]);
  });

  it("geçersiz geçiş (çift iade) → 409, bulunamadı → 404", async () => {
    fake = createFakeSupabase({}, { rpc: { resolve_withdrawal: () => ({ error: { message: "INVALID_TRANSITION" } }) } });
    expect((await call({ id: "w1", status: "rejected" })).status).toBe(409);
    fake = createFakeSupabase({}, { rpc: { resolve_withdrawal: () => ({ error: { message: "WITHDRAWAL_NOT_FOUND" } }) } });
    expect((await call({ id: "w1", status: "rejected" })).status).toBe(404);
  });
});

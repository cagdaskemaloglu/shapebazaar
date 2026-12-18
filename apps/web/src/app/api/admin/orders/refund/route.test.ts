import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { createFakeSupabase } from "@/test/fakeSupabase";

let fake: ReturnType<typeof createFakeSupabase>;
let isAdmin = true;
const refundPaytr = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake.client }));
vi.mock("@/lib/adminGuard", () => ({
  requireAdmin: async () => (isAdmin ? { ok: true } : { ok: false, response: NextResponse.json({ error: "x" }, { status: 403 }) }),
}));
vi.mock("@/lib/paytr", async (orig) => ({ ...(await orig<typeof import("@/lib/paytr")>()), refundPaytr: (...a: unknown[]) => refundPaytr(...a) }));

const { POST } = await import("./route");

const ORDER = "0f8fad5b-d9cb-469f-a165-70867728950e";
const call = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/admin/orders/refund", { method: "POST", body: JSON.stringify(body) }));

function seed(o: Record<string, unknown> = {}) {
  fake = createFakeSupabase({
    orders: [{ id: ORDER, status: "cancelled", total_amount: 250, refund_pending: true, payment_id: null, ...o }],
  });
}

beforeEach(() => {
  Object.assign(process.env, { PAYTR_MERCHANT_ID: "1", PAYTR_MERCHANT_KEY: "k", PAYTR_MERCHANT_SALT: "s", PAYTR_TEST_MODE: "1" });
  isAdmin = true;
  refundPaytr.mockReset().mockResolvedValue({ ok: true });
  seed();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("admin iade", () => {
  it("admin değilse 403, PayTR çağrılmaz", async () => {
    isAdmin = false;
    expect((await call({ orderId: ORDER })).status).toBe(403);
    expect(refundPaytr).not.toHaveBeenCalled();
  });

  it("iade bekliyor değilse 409 (çift iade olmaz)", async () => {
    seed({ refund_pending: false, status: "refunded" });
    const res = await call({ orderId: ORDER });
    expect(res.status).toBe(409);
    expect(refundPaytr).not.toHaveBeenCalled();
  });

  it("tutar verilmezse sipariş tutarının tamamı, tiresiz oid ile iade; sipariş refunded olur", async () => {
    const res = await call({ orderId: ORDER });
    expect(res.status).toBe(200);
    expect(refundPaytr).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      merchantOid: "0f8fad5bd9cb469fa16570867728950e", amountTL: 250,
    }));
    expect(fake.tables.orders[0]).toMatchObject({ status: "refunded", refund_pending: false });
  });

  it("aynı istek ikinci kez gelirse PayTR'a tekrar gitmez", async () => {
    await call({ orderId: ORDER });
    expect((await call({ orderId: ORDER })).status).toBe(409);
    expect(refundPaytr).toHaveBeenCalledTimes(1);
  });

  it.each([[0], [-5], ["abc"], [2501]])("geçersiz tutar %j → 400", async (amountTL) => {
    expect((await call({ orderId: ORDER, amountTL })).status).toBe(400);
    expect(refundPaytr).not.toHaveBeenCalled();
  });

  it("PayTR hata verirse 502 ve sipariş değişmez", async () => {
    refundPaytr.mockResolvedValue({ ok: false, errNo: "009", message: "yetersiz" });
    const res = await call({ orderId: ORDER });
    expect(res.status).toBe(502);
    expect(fake.tables.orders[0]).toMatchObject({ refund_pending: true, status: "cancelled" });
  });

  it("PayTR yapılandırması yoksa 503", async () => {
    delete process.env.PAYTR_TEST_MODE;
    expect((await call({ orderId: ORDER })).status).toBe(503);
  });
});

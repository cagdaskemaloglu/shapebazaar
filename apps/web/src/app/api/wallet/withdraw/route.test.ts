import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createFakeSupabase } from "@/test/fakeSupabase";

let fake: ReturnType<typeof createFakeSupabase>;
let currentUser: { id: string } | null = { id: "u1" };

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake.client }));
vi.mock("@/lib/supabase/requestClient", () => ({ createRequestClient: async () => ({ supabase: null, user: currentUser }) }));

const { POST } = await import("./route");

const IBAN = "TR330006100519786457841326"; // geçerli örnek IBAN
const call = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/wallet/withdraw", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  currentUser = { id: "u1" };
  fake = createFakeSupabase({}, { rpc: { request_withdrawal: () => ({ data: "w1" }) } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("çekim talebi", () => {
  it("giriş yoksa 401, veritabanına gidilmez", async () => {
    currentUser = null;
    expect((await call({ amount: 100, iban: IBAN, fullName: "Ali Veli" })).status).toBe(401);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it.each([
    [{ amount: 49.99, iban: IBAN, fullName: "Ali Veli" }, "WITHDRAWAL_BELOW_MIN"],
    [{ amount: "abc", iban: IBAN, fullName: "Ali Veli" }, "WITHDRAWAL_BELOW_MIN"],
    [{ amount: -100, iban: IBAN, fullName: "Ali Veli" }, "WITHDRAWAL_BELOW_MIN"],
    [{ amount: 100001, iban: IBAN, fullName: "Ali Veli" }, "WITHDRAWAL_TOO_HIGH"],
    [{ amount: 100, iban: "TR000000000000000000000000", fullName: "Ali Veli" }, "INVALID_IBAN"],
    [{ amount: 100, iban: IBAN, fullName: "A" }, "INVALID_NAME"],
  ])("geçersiz girdi %j → %s (veritabanına gidilmez)", async (body, code) => {
    const res = await call(body);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe(code);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it("tutar kuruşa yuvarlanır, IBAN normalize edilir, kullanıcı kimliği oturumdan gelir", async () => {
    const res = await call({ amount: 100.456, iban: "tr33 0006 1005 1978 6457 8413 26", fullName: "  Ali Veli ", uid: "baskasi" });
    expect(res.status).toBe(200);
    expect(fake.rpcCalls).toEqual([{
      fn: "request_withdrawal",
      args: { uid: "u1", p_amount: 100.46, p_iban: IBAN, p_full_name: "Ali Veli", p_min: 50 },
    }]);
    expect(await res.json()).toEqual({ ok: true, id: "w1" });
  });

  it("yetersiz bakiye → 400 INSUFFICIENT_BALANCE", async () => {
    fake = createFakeSupabase({}, { rpc: { request_withdrawal: () => ({ error: { message: "INSUFFICIENT_BALANCE" } }) } });
    const res = await call({ amount: 100, iban: IBAN, fullName: "Ali Veli" });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("INSUFFICIENT_BALANCE");
  });

  it("diğer veritabanı hataları → 500", async () => {
    fake = createFakeSupabase({}, { rpc: { request_withdrawal: () => ({ error: { message: "boom" } }) } });
    expect((await call({ amount: 100, iban: IBAN, fullName: "Ali Veli" })).status).toBe(500);
  });
});

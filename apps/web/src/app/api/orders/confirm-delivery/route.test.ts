import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { calcOrderEarnings } from "@shapebazaar/shared";
import { createFakeSupabase } from "@/test/fakeSupabase";

let fake: ReturnType<typeof createFakeSupabase>;
let currentUser: { id: string } | null = { id: "buyer" };

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake.client }));
vi.mock("@/lib/supabase/requestClient", () => ({ createRequestClient: async () => ({ supabase: null, user: currentUser }) }));

const { POST } = await import("./route");

const ORDER = "0f8fad5b-d9cb-469f-a165-70867728950e";
const ITEMS = [
  { id: "i1", order_id: ORDER, model_id: "m1", model_title: "Vazo", model_price: 40, print_cost: 60, item_total: 100, quantity: 1 },
  { id: "i2", order_id: ORDER, model_id: "m2", model_title: "Saksı", model_price: 0, print_cost: 50, item_total: 50, quantity: 2 },
];
type Credit = { user_id: string; amount: number; payout_key: string };

type Job = { order_id: string; printer_id: string; order_item_id: string | null; quantity: number | null; batch_no: number; status: string };
function seed(o: Record<string, unknown> = {}, jobs: Job[] = [{ order_id: ORDER, printer_id: "printer", order_item_id: null, quantity: null, batch_no: 0, status: "done" }]) {
  fake = createFakeSupabase({
    orders: [{ id: ORDER, buyer_id: "buyer", status: "shipped", shipping_cost: 30, ...o }],
    order_items: ITEMS.map((i) => ({ ...i })),
    print_jobs: jobs,
    models: [{ id: "m1", designer_id: "designer" }, { id: "m2", designer_id: "designer2" }],
  }, { rpc: { payout_order_delivery: () => ({ data: { delivered: true, credited: 3 } }) } });
}
const call = (orderId: unknown = ORDER) =>
  POST(new NextRequest("http://localhost/api/orders/confirm-delivery", { method: "POST", body: JSON.stringify({ orderId }) }));
const credits = () => fake.rpcCalls[0].args.p_credits as Credit[];

beforeEach(() => {
  currentUser = { id: "buyer" };
  seed();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("teslim onayı ve kazanç dağıtımı", () => {
  it("giriş yoksa 401", async () => {
    currentUser = null;
    expect((await call()).status).toBe(401);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it("başkasının siparişi / kargoda değil → 409, ödeme fonksiyonu çağrılmaz", async () => {
    currentUser = { id: "someone" };
    expect((await call()).status).toBe(409);
    currentUser = { id: "buyer" };
    seed({ status: "paid" });
    expect((await call()).status).toBe(409);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it("kazançlar sunucuda hesaplanır; alıcı kimliği oturumdan; anahtarlar tekil", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    const { fn, args } = fake.rpcCalls[0];
    expect(fn).toBe("payout_order_delivery");
    expect(args.p_buyer_id).toBe("buyer");
    const c = credits();
    const keys = c.map((x) => x.payout_key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.sort()).toEqual(["design:i1", "print:0", "ship:0"]); // ücretsiz modelde tasarımcı kaydı yok

    const e = calcOrderEarnings(ITEMS, 30);
    const sum = (uid: string) => Math.round(c.filter((x) => x.user_id === uid).reduce((s, x) => s + x.amount, 0) * 100);
    expect(sum("designer")).toBe(e.items[0].designerK);
    expect(c.every((x) => x.amount > 0)).toBe(true);
  });

  it("parti siparişinde her yazıcı kendi partisi için ayrı anahtar alır", async () => {
    seed({}, [
      { order_id: ORDER, printer_id: "p1", order_item_id: "i2", quantity: 1, batch_no: 1, status: "done" },
      { order_id: ORDER, printer_id: "p2", order_item_id: "i2", quantity: 1, batch_no: 2, status: "done" },
    ]);
    await call();
    const keys = credits().filter((x) => x.user_id === "p1" || x.user_id === "p2").map((x) => `${x.user_id}:${x.payout_key}`);
    expect(keys).toEqual(expect.arrayContaining(["p1:print:1", "p2:print:2"]));
  });

  it("fonksiyon hata verirse 500 (hiçbir şey yazılmadı, tekrar denenebilir)", async () => {
    fake = createFakeSupabase(fake.tables, { rpc: { payout_order_delivery: () => ({ error: { message: "x" } }) } });
    expect((await call()).status).toBe(500);
  });

  it("eşzamanlı ikinci çağrı (delivered=false) → 409", async () => {
    fake = createFakeSupabase(fake.tables, { rpc: { payout_order_delivery: () => ({ data: { delivered: false, credited: 0 } }) } });
    expect((await call()).status).toBe(409);
  });

  it("orderId yoksa 400", async () => {
    expect((await call(123)).status).toBe(400);
  });
});

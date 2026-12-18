import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createFakeSupabase } from "@/test/fakeSupabase";

let fake: ReturnType<typeof createFakeSupabase>;
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake.client }));

const { GET } = await import("./route");

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const order = (id: string, o: Record<string, unknown> = {}) =>
  ({ id, buyer_id: `buyer-${id}`, status: "shipped", shipping_cost: 30, shipped_at: ago(8), ...o });

function seed(orders: Record<string, unknown>[], disputes: Record<string, unknown>[] = []) {
  fake = createFakeSupabase({
    orders,
    order_disputes: disputes,
    order_items: orders.map((o) => ({ id: `item-${o.id}`, order_id: o.id, model_id: "m1", model_title: "Vazo", model_price: 40, print_cost: 60, item_total: 100, quantity: 1 })),
    print_jobs: orders.map((o) => ({ order_id: o.id, printer_id: "printer", order_item_id: null, quantity: null, batch_no: 0, status: "done" })),
    models: [{ id: "m1", designer_id: "designer" }],
  }, {
    rpc: {
      // Gerçek fonksiyon gibi: yalnız kargodaki ve alıcısı eşleşen siparişi teslim eder
      payout_order_delivery: (a) => {
        const o = fake.tables.orders.find((r) => r.id === a.p_order_id && r.buyer_id === a.p_buyer_id && r.status === "shipped");
        if (!o) return { data: { delivered: false } };
        o.status = "delivered";
        return { data: { delivered: true, credited: (a.p_credits as unknown[]).length } };
      },
    },
  });
}

const call = (auth = "Bearer s3cret") =>
  GET(new NextRequest("http://localhost/api/cron/auto-confirm-delivery", { headers: { authorization: auth } }));

beforeEach(() => {
  process.env.CRON_SECRET = "s3cret";
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("otomatik teslim onayı (cron)", () => {
  it("gizli anahtar yoksa ya da yanlışsa 401; CRON_SECRET tanımsızken 'Bearer undefined' geçmez", async () => {
    seed([order("a")]);
    expect((await call("Bearer yanlis")).status).toBe(401);
    delete process.env.CRON_SECRET;
    expect((await call("Bearer undefined")).status).toBe(401);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it("7 günü geçen kargodaki sipariş onaylanır, kazanç yazılır, onaylayan 'auto'", async () => {
    seed([order("a"), order("b", { shipped_at: ago(3) }), order("c", { status: "delivered", shipped_at: ago(20) })]);
    const res = await call();
    expect(await res.json()).toMatchObject({ confirmed: 1, held: 0, failed: 0 });
    expect(fake.rpcCalls.map((c) => c.args.p_order_id)).toEqual(["a"]);
    // alıcı kimliği siparişten (oturum yok); kazançlar sunucuda hesaplanır
    expect(fake.rpcCalls[0].args.p_buyer_id).toBe("buyer-a");
    expect((fake.rpcCalls[0].args.p_credits as { payout_key: string }[]).map((c) => c.payout_key).sort())
      .toEqual(["design:item-a", "print:0", "ship:0"]);
    expect(fake.tables.orders.find((o) => o.id === "a")).toMatchObject({ status: "delivered", delivery_confirmed_by: "auto" });
    expect(fake.tables.orders.find((o) => o.id === "b")!.status).toBe("shipped");
  });

  it("açık sorun bildirimi olan sipariş bekletilir; kapanmış bildirim engellemez", async () => {
    seed([order("a"), order("b")], [
      { order_id: "a", status: "open" },
      { order_id: "b", status: "rejected" },
    ]);
    expect(await (await call()).json()).toMatchObject({ confirmed: 1, held: 1 });
    expect(fake.tables.orders.find((o) => o.id === "a")!.status).toBe("shipped");
    expect(fake.tables.orders.find((o) => o.id === "b")!.status).toBe("delivered");
  });

  it("sorun bildirimleri okunamazsa HİÇBİR sipariş onaylanmaz", async () => {
    seed([order("a")]);
    fake = createFakeSupabase(fake.tables, { failOn: (t) => t === "order_disputes" });
    expect((await call()).status).toBe(500);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it("tekrar çalışması güvenli: ikinci çalıştırmada onaylanacak bir şey kalmaz", async () => {
    seed([order("a")]);
    await call();
    expect(await (await call()).json()).toMatchObject({ confirmed: 0 });
    expect(fake.rpcCalls).toHaveLength(1);
  });
});

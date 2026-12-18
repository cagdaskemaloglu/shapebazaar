import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createFakeSupabase } from "@/test/fakeSupabase";
import { computeCallbackHash, orderIdToOid } from "@/lib/paytr";

let fake: ReturnType<typeof createFakeSupabase>;
const sendOrderConfirmation = vi.fn(async (..._args: unknown[]) => {});

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake.client }));
vi.mock("@/lib/email/resend", () => ({ sendOrderConfirmation: (...a: unknown[]) => sendOrderConfirmation(...a) }));
const notifyPrintOffers = vi.fn(async (..._args: unknown[]) => 0);
vi.mock("@/lib/offerEmail", () => ({ notifyPrintOffers: (...a: unknown[]) => notifyPrintOffers(...a) }));

const { POST } = await import("./route");

const ENV = { PAYTR_MERCHANT_ID: "123", PAYTR_MERCHANT_KEY: "KEY", PAYTR_MERCHANT_SALT: "SALT", PAYTR_TEST_MODE: "1" };
const cfg = { merchantId: "123", merchantKey: "KEY", merchantSalt: "SALT", testMode: "1" as const };
const ORDER = "0f8fad5b-d9cb-469f-a165-70867728950e";
const BUYER = "11111111-1111-1111-1111-111111111111";

function notify(status: string, total: string, opts: { badHash?: boolean; oid?: string } = {}) {
  const n = { merchant_oid: opts.oid ?? orderIdToOid(ORDER), status, total_amount: total };
  const form = new FormData();
  for (const [k, v] of Object.entries(n)) form.set(k, v);
  form.set("hash", opts.badHash ? "AAAA" : computeCallbackHash(cfg, n));
  return POST(new NextRequest("http://localhost/api/payment/callback", { method: "POST", body: form }));
}

function seed(order: Record<string, unknown>) {
  fake = createFakeSupabase({
    orders: [{ id: ORDER, buyer_id: BUYER, status: "pending", total_amount: 250, recipient_name: "Ali", refund_pending: false, order_type: "standard", plan: null, ...order }],
    order_items: [{ order_id: ORDER, model_title: "Vazo" }],
    profiles: [{ id: BUYER, region: "TR" }],
    print_jobs: [],
  }, { users: { [BUYER]: { email: "ali@example.com" } } });
}

beforeEach(() => {
  Object.assign(process.env, ENV);
  sendOrderConfirmation.mockClear();
  notifyPrintOffers.mockClear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("PayTR bildirimi", () => {
  it("yapılandırma yoksa 500 (OK dönmez → PayTR yeniden dener)", async () => {
    seed({});
    delete process.env.PAYTR_TEST_MODE;
    const res = await notify("success", "25000");
    expect(res.status).toBe(500);
  });

  it("hash yanlışsa 400 ve hiçbir şey yazılmaz", async () => {
    seed({});
    const res = await notify("success", "25000", { badHash: true });
    expect(res.status).toBe(400);
    expect(fake.calls).toHaveLength(0);
    expect(fake.tables.orders[0].status).toBe("pending");
  });

  it("başarılı ödeme: paid + paid_at, tek yazıcı işi, tek e-posta, düz metin OK", async () => {
    seed({});
    const res = await notify("success", "25000");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("OK");
    expect(fake.tables.orders[0].status).toBe("paid");
    expect(fake.tables.orders[0].paid_at).toBeTruthy();
    expect(fake.tables.print_jobs).toEqual([{ order_id: ORDER, batch_no: 0, status: "available", region: "TR" }]);
    expect(sendOrderConfirmation).toHaveBeenCalledTimes(1);
  });

  it("aynı bildirim tekrar gelir: ikinci kez e-posta/iş yok, yine OK", async () => {
    seed({});
    await notify("success", "25000");
    const res = await notify("success", "25000");
    expect(await res.text()).toBe("OK");
    expect(sendOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(fake.tables.print_jobs).toHaveLength(1);
  });

  it("eşzamanlı iki bildirim: koşullu geçiş sayesinde tek e-posta", async () => {
    seed({});
    const [a, b] = await Promise.all([notify("success", "25000"), notify("success", "25000")]);
    expect([await a.text(), await b.text()]).toEqual(["OK", "OK"]);
    expect(sendOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(fake.tables.print_jobs).toHaveLength(1);
  });

  it("ilk denemede iş oluşturulamazsa 500; tekrar gelen bildirim işi tamamlar", async () => {
    seed({});
    let fail = true;
    const realFrom = fake.client.from;
    fake.client.from = (t: string) => {
      const b = realFrom(t);
      if (t === "print_jobs" && fail) {
        const failing = { then: (r: (v: unknown) => unknown) => Promise.resolve(r({ data: null, error: { message: "x" } })) };
        return { ...b, upsert: () => ({ ...failing, select: () => failing }) } as unknown as typeof b;
      }
      return b;
    };
    expect((await notify("success", "25000")).status).toBe(500);
    expect(fake.tables.orders[0].status).toBe("paid");
    fail = false;
    const res = await notify("success", "25000");
    expect(await res.text()).toBe("OK");
    expect(fake.tables.print_jobs).toHaveLength(1);
    expect(sendOrderConfirmation).toHaveBeenCalledTimes(1);
  });

  it("eksik tutar: ödendi sayılmaz, iptal + iade bekliyor, iş açılmaz", async () => {
    seed({});
    const res = await notify("success", "24999");
    expect(await res.text()).toBe("OK");
    expect(fake.tables.orders[0]).toMatchObject({ status: "cancelled", refund_pending: true, cancel_reason: "amount_mismatch" });
    expect(fake.tables.print_jobs).toHaveLength(0);
    expect(sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it("iptal edilmiş siparişe gelen ödeme: iade bekliyor, durum iptal kalır", async () => {
    seed({ status: "cancelled" });
    await notify("success", "25000");
    expect(fake.tables.orders[0]).toMatchObject({ status: "cancelled", refund_pending: true });
    expect(fake.tables.print_jobs).toHaveLength(0);
  });

  it("başarısız ödeme: pending → cancelled (payment_failed)", async () => {
    seed({});
    await notify("failed", "25000");
    expect(fake.tables.orders[0]).toMatchObject({ status: "cancelled", cancel_reason: "payment_failed" });
  });

  it("başarısız bildirim ödenmiş siparişi bozmaz", async () => {
    seed({ status: "paid" });
    await notify("failed", "25000");
    expect(fake.tables.orders[0].status).toBe("paid");
  });

  it("teslim tarihli sipariş: plandaki her parti yazıcıya teklif edilir", async () => {
    seed({
      order_type: "scheduled",
      plan: { batches: [
        { orderItemId: "i1", printerId: "p1", quantity: 30, plates: 2, shipByDay: 3 },
        { orderItemId: "i1", printerId: "p2", quantity: 20, plates: 1, shipByDay: 4 },
      ] },
    });
    await notify("success", "25000");
    expect(fake.tables.print_jobs.map((j) => [j.batch_no, j.status, j.offered_to, j.quantity])).toEqual([
      [1, "offered", "p1", 30],
      [2, "offered", "p2", 20],
    ]);
    expect(fake.tables.print_jobs.every((j) => typeof j.offer_expires_at === "string")).toBe(true);
    // Teklif e-postası yalnız yeni eklenen iki parti için, bir kez
    expect(notifyPrintOffers).toHaveBeenCalledTimes(1);
    expect((notifyPrintOffers.mock.calls[0][1] as { offered_to: string }[]).map((o) => o.offered_to)).toEqual(["p1", "p2"]);
    await notify("success", "25000");
    expect(notifyPrintOffers).toHaveBeenCalledTimes(1);
  });

  it("standart siparişte teklif e-postası yok", async () => {
    seed({});
    await notify("success", "25000");
    expect(notifyPrintOffers).not.toHaveBeenCalled();
  });

  it("veritabanı okuma hatasında OK dönmez", async () => {
    seed({});
    fake = createFakeSupabase(fake.tables, { failOn: (t, op) => t === "orders" && op === "select" });
    expect((await notify("success", "25000")).status).toBe(500);
  });

  it("bilinmeyen sipariş: OK (PayTR'ı sonsuz döngüye sokmaz), yazma yok", async () => {
    seed({});
    const res = await notify("success", "25000", { oid: "ffffffffffffffffffffffffffffffff" });
    expect(await res.text()).toBe("OK");
    expect(fake.calls).toHaveLength(0);
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createFakeSupabase } from "@/test/fakeSupabase";
import { DISTANCE_SALES_VERSION } from "@shapebazaar/shared";

let fake: ReturnType<typeof createFakeSupabase>;
let currentUser: { id: string; email?: string } | null = { id: "buyer", email: "b@example.com" };
const createPaytrToken = vi.fn(async (..._a: unknown[]) => "TOKEN");

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake.client }));
vi.mock("@/lib/supabase/requestClient", () => ({ createRequestClient: async () => ({ supabase: null, user: currentUser }) }));
vi.mock("@/lib/paytr", async (orig) => ({ ...(await orig<typeof import("@/lib/paytr")>()), createPaytrToken: (...a: unknown[]) => createPaytrToken(...a) }));

const { POST } = await import("./route");

const MODEL = "0f8fad5b-d9cb-469f-a165-70867728950e";
const address = { name: "Ali Veli", city: "İzmir", district: "Konak", line1: "Cumhuriyet Blv. 1", phone: "05551112233" };
const items = [{ modelId: MODEL, modelTitle: "Vazo", material: "PLA", colorName: "Beyaz", colorHex: "#FFFFFF", scale: "100%", infill: "25% (Standart)", quantity: 2 }];
const call = (body: Record<string, unknown>) =>
  POST(new NextRequest("http://localhost/api/payment/init", { method: "POST", body: JSON.stringify({ items, address, legal: { accepted: true, version: DISTANCE_SALES_VERSION }, ...body }) }));

/** Sunucunun hesapladığı toplam (PRICE_CHANGED yanıtından) */
async function serverTotal(): Promise<number> {
  const res = await call({ grandTotal: -1 });
  if (res.status !== 409) throw new Error(JSON.stringify(await res.json()));
  return (await res.json()).serverTotal;
}

beforeEach(() => {
  Object.assign(process.env, { PAYTR_MERCHANT_ID: "1", PAYTR_MERCHANT_KEY: "k", PAYTR_MERCHANT_SALT: "s", PAYTR_TEST_MODE: "1" });
  currentUser = { id: "buyer", email: "b@example.com" };
  createPaytrToken.mockClear();
  fake = createFakeSupabase({
    models: [{ id: MODEL, title: "Vazo", base_price: 40, is_free: false, weight_grams: 50, is_published: true, geometry_status: "ok" }],
    profiles: [{ id: "buyer", full_name: "Ali", phone: null }],
    orders: [], order_items: [],
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("ödeme başlatma", () => {
  it("giriş yoksa 401 UNAUTHORIZED", async () => {
    currentUser = null;
    const res = await call({ grandTotal: 1 });
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("UNAUTHORIZED");
  });

  it("adres eksikse 400 INVALID_ADDRESS, sipariş yazılmaz", async () => {
    const res = await POST(new NextRequest("http://localhost/api/payment/init", { method: "POST", body: JSON.stringify({ items, address: { name: "A" }, grandTotal: 1 }) }));
    expect((await res.json()).code).toBe("INVALID_ADDRESS");
    expect(fake.tables.orders).toHaveLength(0);
  });

  it("istemci toplamı tutmuyorsa 409 PRICE_CHANGED ve sunucu toplamı; sipariş yazılmaz", async () => {
    const total = await serverTotal();
    expect(total).toBeGreaterThan(0);
    expect(fake.tables.orders).toHaveLength(0);
  });

  it("bireysel sipariş: tutar sunucudan, pending, tiresiz oid, kalemler yazılır", async () => {
    const total = await serverTotal();
    const res = await call({ grandTotal: total });
    expect(res.status).toBe(200);
    const { paymentUrl, orderId } = await res.json();
    expect(paymentUrl).toMatch(/TOKEN$/);
    const order = fake.tables.orders[0];
    expect(order).toMatchObject({ id: orderId, buyer_id: "buyer", status: "pending", total_amount: total });
    expect(order.billing_type).toBeUndefined(); // bireyselde fatura kolonu yazılmaz (020 öncesi deploy güvenli)
    expect(order.payment_id).toBe(String(orderId).replace(/-/g, ""));
    expect(order.billing_company).toBeUndefined();
    expect(order.legal_version).toBe(DISTANCE_SALES_VERSION);
    expect(Math.abs(Date.parse(String(order.legal_accepted_at)) - Date.now())).toBeLessThan(5000); // sunucu saati
    expect(fake.tables.order_items).toHaveLength(1);
    expect(createPaytrToken).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ amountKurus: Math.round(total * 100) }));
  });

  it("kurumsal fatura bilgisi doğrulanıp kaydedilir", async () => {
    const total = await serverTotal();
    const res = await call({ grandTotal: total, billing: { type: "corporate", companyName: " Acme  Ltd ", taxId: "123 456 7890", taxOffice: "Kadıköy" } });
    expect(res.status).toBe(200);
    expect(fake.tables.orders[0]).toMatchObject({
      billing_type: "corporate", billing_company: "Acme Ltd", billing_tax_id: "1234567890", billing_tax_office: "Kadıköy",
    });
  });

  it("geçersiz vergi no → 400 INVALID_BILLING, sipariş yazılmaz, PayTR'a gidilmez", async () => {
    const res = await call({ grandTotal: 1, billing: { type: "corporate", companyName: "Acme", taxId: "1234567891", taxOffice: "Kadıköy" } });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "INVALID_BILLING", field: "taxId" });
    expect(fake.tables.orders).toHaveLength(0);
    expect(createPaytrToken).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, "LEGAL_NOT_ACCEPTED"],
    [{ accepted: false, version: DISTANCE_SALES_VERSION }, "LEGAL_NOT_ACCEPTED"],
    [{ accepted: true, version: "2020-01-01" }, "LEGAL_VERSION_CHANGED"],
  ])("sözleşme onayı yok/eski (%j) → 400 %s, sipariş yazılmaz", async (legal, code) => {
    const total = await serverTotal();
    const res = await call({ grandTotal: total, legal });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe(code);
    expect(fake.tables.orders).toHaveLength(0);
    expect(createPaytrToken).not.toHaveBeenCalled();
  });

  it("PayTR token hatası → 502 ve bekleyen sipariş silinir", async () => {
    const total = await serverTotal();
    createPaytrToken.mockRejectedValueOnce(new Error("paytr down"));
    const res = await call({ grandTotal: total });
    expect(res.status).toBe(502);
    expect(fake.tables.orders).toHaveLength(0);
  });
});

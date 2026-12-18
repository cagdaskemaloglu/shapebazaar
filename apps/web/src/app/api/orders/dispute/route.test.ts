import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createFakeSupabase } from "@/test/fakeSupabase";

let fake: ReturnType<typeof createFakeSupabase>;
let currentUser: { id: string } | null = { id: "buyer" };
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake.client }));
vi.mock("@/lib/supabase/requestClient", () => ({ createRequestClient: async () => ({ supabase: null, user: currentUser }) }));

const { POST, GET } = await import("./route");

const ORDER = "0f8fad5b-d9cb-469f-a165-70867728950e";
const jpg = (bytes = 10, type = "image/jpeg") => new File([new Uint8Array(bytes)], "p.jpg", { type });

function post(fields: Record<string, string>, photos: File[] = []) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  for (const p of photos) fd.append("photos", p);
  return POST(new NextRequest("http://localhost/api/orders/dispute", { method: "POST", body: fd }));
}
const valid = { orderId: ORDER, reason: "damaged", description: "Parça kırık geldi, kutu ezikti" };

let n = 0;
let BUYER = "buyer-0";
beforeEach(() => {
  // süreç içi oran sınırı (kullanıcı başına saatte 5) testler arasında taşınmasın: her testte yeni alıcı
  BUYER = `buyer-${++n}`;
  currentUser = { id: BUYER };
  fake = createFakeSupabase({
    orders: [{ id: ORDER, buyer_id: BUYER, status: "shipped", delivered_at: null, recipient_name: "Ali" }],
    order_disputes: [],
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sorun bildir", () => {
  it("giriş yoksa 401", async () => {
    currentUser = null;
    expect((await post(valid)).status).toBe(401);
  });

  it("geçerli bildirim fotoğraflarla kaydedilir; alıcı ve sipariş oturumdan/sunucudan", async () => {
    const res = await post(valid, [jpg(), jpg(20, "image/png")]);
    expect(res.status).toBe(200);
    const row = fake.tables.order_disputes[0];
    expect(row).toMatchObject({ order_id: ORDER, buyer_id: BUYER, reason: "damaged", description: valid.description });
    expect(row.photo_paths).toHaveLength(2);
    expect(Object.keys(fake.storage["dispute-photos"])).toEqual(row.photo_paths);
    expect((row.photo_paths as string[])[1]).toMatch(new RegExp(`^${ORDER}/.+/2\\.png$`));
  });

  it("başkasının siparişi 404, kargoda/teslimde olmayan sipariş 409; hiçbir şey yazılmaz", async () => {
    currentUser = { id: "someone" };
    expect((await post(valid)).status).toBe(404);
    currentUser = { id: BUYER };
    fake.tables.orders[0].status = "paid";
    expect((await post(valid)).status).toBe(409);
    fake.tables.orders[0].status = "delivered";
    fake.tables.orders[0].delivered_at = new Date(Date.now() - 40 * 86_400_000).toISOString();
    expect(await (await post(valid)).json()).toMatchObject({ code: "NOT_ALLOWED" });
    expect(fake.tables.order_disputes).toHaveLength(0);
  });

  it.each([
    [{ reason: "fiyat" }, "INVALID_REASON"],
    [{ description: "kısa" }, "INVALID_DESCRIPTION"],
    [{ orderId: "1 OR 1=1" }, "INVALID_ORDER"],
  ])("geçersiz alan %j → 400 %s", async (patch, code) => {
    const res = await post({ ...valid, ...patch });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe(code);
  });

  it("fotoğraf kuralları: en çok 4, yalnız jpeg/png/webp, 5 MB sınırı; 6. istekte oran sınırı", async () => {
    expect((await (await post(valid, [jpg(), jpg(), jpg(), jpg(), jpg()])).json()).code).toBe("TOO_MANY_PHOTOS");
    expect((await (await post(valid, [jpg(10, "image/svg+xml")])).json()).code).toBe("INVALID_PHOTO_TYPE");
    expect((await (await post(valid, [jpg(5 * 1024 * 1024 + 1)])).json()).code).toBe("PHOTO_TOO_LARGE");
    expect(fake.tables.order_disputes).toHaveLength(0);
    await post({ ...valid, reason: "x" });
    await post({ ...valid, reason: "x" });
    expect((await post(valid)).status).toBe(429);
  });

  it("açık bildirim zaten varsa (tekil indeks) 409 DISPUTE_EXISTS ve yüklenen fotoğraflar silinir", async () => {
    fake = createFakeSupabase(fake.tables, { failOn: (t, op) => t === "order_disputes" && op === "insert" ? { message: "dup", code: "23505" } : false });
    const res = await post(valid, [jpg()]);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("DISPUTE_EXISTS");
    expect(Object.keys(fake.storage["dispute-photos"] ?? {})).toHaveLength(0);
  });

  it("GET yalnız kendi bildirimlerini döndürür", async () => {
    fake.tables.order_disputes.push(
      { id: "d1", order_id: ORDER, buyer_id: BUYER, status: "open", created_at: "2026-12-01" },
      { id: "d2", order_id: ORDER, buyer_id: "someone", status: "open", created_at: "2026-12-02" },
    );
    const res = await GET(new NextRequest(`http://localhost/api/orders/dispute?orderId=${ORDER}`));
    expect((await res.json()).disputes.map((d: { id: string }) => d.id)).toEqual(["d1"]);
  });
});

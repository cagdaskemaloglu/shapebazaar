import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createFakeSupabase } from "@/test/fakeSupabase";

let fake: ReturnType<typeof createFakeSupabase>;
const sendOrderDelayNotice = vi.fn(async (..._a: unknown[]) => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake.client }));
vi.mock("@/lib/email/resend", () => ({ sendOrderDelayNotice: (...a: unknown[]) => sendOrderDelayNotice(...a) }));

const { GET } = await import("./route");

const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
const call = () => GET(new NextRequest("http://localhost/api/cron/delay-monitor", { headers: { authorization: "Bearer s3cret" } }));

beforeEach(() => {
  process.env.CRON_SECRET = "s3cret";
  delete process.env.RESEND_API_KEY;
  sendOrderDelayNotice.mockClear();
  fake = createFakeSupabase({
    orders: [
      { id: "late-std", buyer_id: "b1", status: "paid", order_type: "standard", paid_at: ago(6), due_at: null, recipient_name: "Ali", delay_notified_at: null },
      { id: "fresh-std", buyer_id: "b2", status: "paid", order_type: "standard", paid_at: ago(1), due_at: null, delay_notified_at: null },
      { id: "late-batch", buyer_id: "b3", status: "in_print", order_type: "scheduled", paid_at: ago(3), due_at: ago(-4), delay_notified_at: null },
      { id: "shipped", buyer_id: "b4", status: "shipped", order_type: "standard", paid_at: ago(20), due_at: null, delay_notified_at: null },
      { id: "unpaid", buyer_id: "b5", status: "paid", order_type: "standard", paid_at: null, due_at: null, delay_notified_at: null },
    ],
    print_jobs: [{ order_id: "late-batch", status: "printing", ship_by: ago(0.5) }],
    profiles: [{ id: "b1", region: "TR" }, { id: "b3", region: "DE" }],
  }, { users: { b1: { email: "b1@x.com" }, b3: { email: "b3@x.com" } } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("gecikme izleme (cron)", () => {
  it("yetkisiz 401", async () => {
    const res = await GET(new NextRequest("http://localhost/api/cron/delay-monitor"));
    expect(res.status).toBe(401);
  });

  it("geciken siparişlerin alıcısına bir kez e-posta; dil bölgeden", async () => {
    expect(await (await call()).json()).toMatchObject({ late: 2, notified: 2 });
    expect(sendOrderDelayNotice.mock.calls.map((c) => (c[0] as { orderId: string; locale: string })))
      .toEqual([expect.objectContaining({ orderId: "late-std", locale: "tr" }), expect.objectContaining({ orderId: "late-batch", locale: "en" })]);
    expect(fake.tables.orders.find((o) => o.id === "late-std")!.delay_notified_at).toBeTruthy();
    expect(fake.tables.orders.find((o) => o.id === "fresh-std")!.delay_notified_at).toBeNull();
  });

  it("tekrar çalışmada ikinci e-posta gitmez (gecikme hâlâ sayılır)", async () => {
    await call();
    sendOrderDelayNotice.mockClear();
    expect(await (await call()).json()).toMatchObject({ late: 2, notified: 0 });
    expect(sendOrderDelayNotice).not.toHaveBeenCalled();
  });
});

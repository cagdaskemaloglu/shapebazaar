import { describe, it, expect, vi, beforeEach } from "vitest";
import { createFakeSupabase } from "@/test/fakeSupabase";

const sendPrintOffer = vi.fn(async (..._a: unknown[]) => ({}));
vi.mock("@/lib/email/resend", () => ({ sendPrintOffer: (...a: unknown[]) => sendPrintOffer(...a) }));

const { notifyPrintOffers } = await import("./offerEmail");

const fake = () => createFakeSupabase({
  profiles: [{ id: "p1", full_name: "Ayşe Baskı", username: "ayse", region: "TR" }, { id: "p2", full_name: null, username: "bob", region: "DE" }],
  order_items: [{ id: "i1", model_title: "Vazo" }],
  orders: [{ id: "o1", city: "İzmir", address_line1: "GİZLİ ADRES", recipient_name: "GİZLİ AD" }],
}, { users: { p1: { email: "ayse@example.com" }, p2: { email: "bob@example.com" } } });

const offer = (over: Record<string, unknown> = {}) => ({
  order_id: "o1", order_item_id: "i1", quantity: 40, offered_to: "p1",
  offer_expires_at: "2026-12-20T10:00:00Z", ship_by: "2026-12-23T10:00:00Z", ...over,
});

beforeEach(() => { sendPrintOffer.mockClear(); vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("notifyPrintOffers", () => {
  it("yazıcı başına e-posta; dil bölgeden; alıcı adı/adresi gönderilmez", async () => {
    const f = fake();
    const n = await notifyPrintOffers(f.client as never, [offer(), offer({ offered_to: "p2", quantity: 10 })]);
    expect(n).toBe(2);
    const [a, b] = sendPrintOffer.mock.calls.map((c) => c[0] as Record<string, unknown>);
    expect(a).toMatchObject({ to: "ayse@example.com", printerName: "Ayşe Baskı", modelTitle: "Vazo", quantity: 40, city: "İzmir", locale: "tr" });
    expect(b).toMatchObject({ to: "bob@example.com", printerName: "@bob", locale: "en" });
    expect(JSON.stringify(sendPrintOffer.mock.calls)).not.toMatch(/GİZLİ/);
  });

  it("teklif edilmemiş/süresiz satır atlanır", async () => {
    const n = await notifyPrintOffers(fake().client as never, [offer({ offered_to: null }), offer({ offer_expires_at: null })]);
    expect(n).toBe(0);
    expect(sendPrintOffer).not.toHaveBeenCalled();
  });

  it("gönderim hatası akışı durdurmaz", async () => {
    sendPrintOffer.mockRejectedValueOnce(new Error("resend down"));
    const n = await notifyPrintOffers(fake().client as never, [offer(), offer({ offered_to: "p2" })]);
    expect(n).toBe(1);
  });
});

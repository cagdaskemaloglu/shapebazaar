import { describe, it, expect, vi } from "vitest";

const send = vi.fn(async (..._a: unknown[]) => ({}));
vi.mock("resend", () => ({ Resend: class { emails = { send: (...a: unknown[]) => send(...a) }; } }));

const { sendPrintOffer, sendOrderConfirmation } = await import("./resend");

describe("e-posta şablonları", () => {
  it("kullanıcı girdisi HTML'e kaçışlanarak girer, konu satırında satır sonu olmaz", async () => {
    await sendPrintOffer({
      to: "a@b.c", printerName: "<script>x</script>", modelTitle: 'Vazo"><img src=x>\nBcc: evil@x.com', quantity: 3,
      city: "İzmir", expiresAt: "2026-12-20T10:00:00Z", shipBy: null, locale: "tr",
    });
    const msg = send.mock.calls[0][0] as { html: string; subject: string };
    expect(msg.html).not.toContain("<script>");
    expect(msg.html).not.toContain("<img src=x>");
    expect(msg.html).toContain("&lt;script&gt;");
    expect(msg.subject).not.toMatch(/[\r\n]/);
  });

  it("sipariş onayında alıcı adı kaçışlanır", async () => {
    send.mockClear();
    await sendOrderConfirmation({ to: "a@b.c", buyerName: "<b>Ali</b>", modelTitle: "Vazo", orderId: "0f8fad5b-d9cb", totalAmount: 10 });
    expect((send.mock.calls[0][0] as { html: string }).html).toContain("&lt;b&gt;Ali&lt;/b&gt;");
  });

  it("sipariş onayı, onaylanan sözleşme sürümünü ve metnin bağlantısını içerir; sürüm yoksa bölüm yok", async () => {
    send.mockClear();
    await sendOrderConfirmation({ to: "a@b.c", buyerName: "Ali", modelTitle: "Vazo", orderId: "0f8fad5b-d9cb", totalAmount: 10, legalVersion: "2026-12-18" });
    const html = (send.mock.calls[0][0] as { html: string }).html;
    expect(html).toContain("sürüm 2026-12-18");
    expect(html).toContain("https://shapebazaar.com/tr/legal/distance-sales");
    send.mockClear();
    await sendOrderConfirmation({ to: "a@b.c", buyerName: "Ali", modelTitle: "Vazo", orderId: "0f8fad5b-d9cb", totalAmount: 10 });
    expect((send.mock.calls[0][0] as { html: string }).html).not.toContain("distance-sales");
  });
});

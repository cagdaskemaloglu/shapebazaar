"use client";
import { useState } from "react";
import { X, Trash2, ShoppingCart, ChevronRight, Shield, Camera, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCartStore } from "@/lib/cart";
import { useCartDrawer } from "@/components/cart/CartDrawerContext";
import { formatPrice } from "@/lib/utils";
import { usePathname } from "next/navigation";
import { SHIPPING_COST_TL, MAX_QUANTITY, cartItemQuantity, rushSurchargeRate } from "@shapebazaar/shared";

type DrawerStep = "cart" | "address" | "payment";

/** Ödeme adımındaki teslim süresi seçenekleri (null = standart sipariş) */
const DELIVERY_OPTIONS: (number | null)[] = [null, 3, 5, 7, 10, 14, 21];

interface QuoteOk {
  ok: true; deliveryDays: number; rushRate: number; parcels: number;
  items: { modelId: string; quantity: number; unitTotal: number; itemTotal: number }[];
  subtotal: number; shipping: number; grandTotal: number;
}
type QuoteState =
  | { state: "idle" }
  | { state: "loading"; days: number }
  | { state: "ok"; quote: QuoteOk; dueAt: number }
  | { state: "error"; days: number; code: string; earliest: number | null };

export function CartDrawer() {
  const t = useTranslations("cart");
  const { isOpen, close } = useCartDrawer();
  const {
    items, removeItem, setQuantity, clearCart,
    shipping, grandTotal,
    address, setAddress,
  } = useCartStore();

  const pathname = usePathname();
  const locale   = pathname.split("/")[1] || "tr";

  const [step,     setStep]     = useState<DrawerStep>("cart");
  const [paying,   setPaying]   = useState(false);
  const [payError, setPayError] = useState("");
  const [deliveryDays, setDeliveryDays] = useState<number | null>(null);
  const [quote, setQuote] = useState<QuoteState>({ state: "idle" });

  if (!isOpen) return null;

  const cartPayload = () => items.map((i) => ({
    modelId:     i.modelId,
    modelTitle:  i.modelTitle,
    material:    i.material,
    colorName:   i.colorName,
    colorHex:    i.colorHex,
    scale:       i.scale,
    infill:      i.infill,
    quantity:    cartItemQuantity(i),
  }));

  /** Teslim süresi seçimi: standartta yerel fiyat; tarihli siparişte sunucu planlar ve fiyatlar (tek doğruluk kaynağı). */
  async function selectDelivery(days: number | null) {
    setDeliveryDays(days);
    setPayError("");
    if (days === null) { setQuote({ state: "idle" }); return; }
    setQuote({ state: "loading", days });
    try {
      const res = await fetch("/api/cart/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: cartPayload(), deliveryDays: days, city: address.city }),
      });
      const data = await res.json().catch(() => ({}));
      // Kullanıcı bu arada başka seçenek seçtiyse eski yanıtı yok say
      setQuote((cur) => {
        if (cur.state !== "loading" || cur.days !== days) return cur;
        return res.ok && data.ok
          ? { state: "ok", quote: data as QuoteOk, dueAt: Date.now() + days * 86400_000 }
          : { state: "error", days, code: data.code ?? "FAILED", earliest: data.earliestDeliveryDays ?? null };
      });
    } catch {
      setQuote((cur) => (cur.state === "loading" && cur.days === days ? { state: "error", days, code: "FAILED", earliest: null } : cur));
    }
  }

  const scheduled = deliveryDays !== null;
  const scheduledQuote = scheduled && quote.state === "ok" ? quote.quote : null;
  const lineTotal = (idx: number, fallback: number) => scheduledQuote?.items[idx]?.itemTotal ?? fallback;
  const shippingTotal = scheduledQuote ? scheduledQuote.shipping : shipping();
  const payTotal = scheduledQuote ? scheduledQuote.grandTotal : grandTotal();
  const canPay = !scheduled || scheduledQuote !== null;
  const dueDate = scheduled && quote.state === "ok"
    ? new Date(quote.dueAt).toLocaleDateString(locale === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "long", weekday: "short" })
    : null;

  async function handlePayment() {
    if (!address.name || !address.city || !address.line1) {
      setPayError(t("address.requiredFields"));
      return;
    }
    if (!canPay) return;
    setPaying(true);
    setPayError("");
    try {
      const res = await fetch("/api/payment/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items:        cartPayload(),
          grandTotal:   payTotal,
          deliveryDays: deliveryDays,
          address,
          locale:      locale === "en" ? "en" : "tr",
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || data.error) {
        setPayError(data.error ?? t("errors.connection"));
        setPaying(false);
        return;
      }
      if (!data.paymentUrl) {
        setPayError(t("errors.noPaymentUrl"));
        setPaying(false);
        return;
      }

      // PayTR güvenli ödeme sayfasına tam sayfa yönlendirme. Sonuç, PayTR'ın sunucuya gönderdiği bildirimle
      // (/api/payment/callback) kaydedilir; yönlendirme sürerken "yönlendiriliyor" durumu açık kalır.
      window.location.href = data.paymentUrl;
    } catch (err) {
      console.error("[payment] error:", err);
      setPayError(t("errors.connection"));
      setPaying(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" onClick={close} />

      <div className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-[440px] bg-[var(--bg-primary)] border-l border-[var(--border)] flex flex-col shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
          <div className="flex items-center gap-2">
            <ShoppingCart size={18} className="text-[#FF6B35]" />
            <span className="font-semibold tracking-tight text-[var(--text-primary)]">{t("header.title")}</span>
            {items.length > 0 && (
              <span className="text-xs text-[var(--text-tertiary)] bg-[var(--bg-secondary)] px-2 py-0.5 rounded-full">
                {t("header.items", { count: items.length })}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {items.length > 0 && step === "cart" && (
              <button onClick={clearCart} className="text-xs text-[var(--text-tertiary)] hover:text-red-400 transition-colors">
                {t("header.clear")}
              </button>
            )}
            <button onClick={close} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[var(--bg-secondary)] text-[var(--text-tertiary)] transition-colors">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Step indicator */}
        {items.length > 0 && (
          <div className="flex items-center gap-2 px-5 py-3 border-b border-[var(--border)] text-xs">
            {(["cart", "address", "payment"] as const).map((s, i) => {
              const currentIdx = ["cart","address","payment"].indexOf(step);
              return (
                <div key={s} className="flex items-center gap-2">
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold transition-all ${
                    step === s ? "bg-[#FF6B35] text-white"
                      : i < currentIdx ? "bg-[rgba(16,185,129,0.15)] text-[#10B981]"
                      : "bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]"
                  }`}>{i + 1}</div>
                  <span className={step === s ? "text-[var(--text-primary)] font-medium" : "text-[var(--text-tertiary)]"}>
                    {[t("steps.cart"), t("steps.address"), t("steps.payment")][i]}
                  </span>
                  {i < 2 && <ChevronRight size={11} className="text-[var(--text-tertiary)]" />}
                </div>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto">

          {/* Empty */}
          {items.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-[var(--text-tertiary)] px-6 text-center">
              <ShoppingCart size={40} className="opacity-20 mb-4" />
              <p className="text-sm font-medium mb-1">{t("empty.title")}</p>
              <p className="text-xs opacity-70">{t("empty.subtitle")}</p>
              <button onClick={close} className="mt-6 text-sm text-[#FF6B35] hover:underline">
                {t("empty.browse")}
              </button>
            </div>
          )}

          {/* STEP: CART */}
          {step === "cart" && items.length > 0 && (
            <div className="flex flex-col divide-y divide-[var(--border)]">
              {items.map((item) => (
                <div key={item.cartItemId} className="flex gap-3.5 px-5 py-5">
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-[var(--bg-secondary)] border border-[var(--border)] shrink-0 flex items-center justify-center">
                    {item.thumbnailUrl ? (
                      <img src={item.thumbnailUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-6 h-6 rounded-full" style={{ background: item.colorHex }} />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-[var(--text-primary)] truncate">{item.modelTitle}</div>
                    <div className="flex items-center gap-1.5 text-xs text-[var(--text-tertiary)] mt-1">
                      <span className="w-2.5 h-2.5 rounded-full border border-[var(--border-strong)]" style={{ background: item.colorHex }} />
                      {item.colorName} · {item.material} · {item.scale} · {item.infill.split(" ")[0]}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-3">
                      <div className="flex items-center rounded-xl border border-[var(--border-strong)] overflow-hidden">
                        <button
                          type="button"
                          aria-label={t("quantity.decrease")}
                          disabled={cartItemQuantity(item) <= 1}
                          onClick={() => setQuantity(item.cartItemId, cartItemQuantity(item) - 1)}
                          className="w-8 h-8 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] disabled:opacity-30"
                        ><Minus size={12} /></button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={MAX_QUANTITY}
                          aria-label={t("quantity.label")}
                          value={cartItemQuantity(item)}
                          onChange={(e) => setQuantity(item.cartItemId, Math.min(MAX_QUANTITY, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
                          className="w-12 h-8 text-center text-sm font-mono font-medium bg-transparent text-[var(--text-primary)] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          aria-label={t("quantity.increase")}
                          disabled={cartItemQuantity(item) >= MAX_QUANTITY}
                          onClick={() => setQuantity(item.cartItemId, cartItemQuantity(item) + 1)}
                          className="w-8 h-8 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] disabled:opacity-30"
                        ><Plus size={12} /></button>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">{formatPrice(item.itemTotal, locale)}</div>
                        {cartItemQuantity(item) > 1 && (
                          <div className="text-[11px] text-[var(--text-tertiary)] tabular-nums">
                            {t("quantity.unitPrice", { price: formatPrice(item.unitTotal ?? item.itemTotal, locale) })}
                          </div>
                        )}
                      </div>
                    </div>
                    {(item.discountRate ?? 0) > 0 && (
                      <div className="text-[11px] text-[#10B981] mt-1">
                        {t("quantity.discount", { percent: Math.round((item.discountRate ?? 0) * 100) })}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => removeItem(item.cartItemId)}
                    className="text-[var(--text-tertiary)] hover:text-red-400 transition-colors shrink-0 mt-1"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* STEP: ADDRESS */}
          {step === "address" && (
            <div className="flex flex-col gap-3 px-5 py-5">
              <h3 className="font-semibold tracking-tight text-[var(--text-primary)]">{t("address.title")}</h3>
              {[
                { label: t("address.fullName"),  key: "name",     placeholder: t("address.fullNamePlaceholder"), type: "text" },
                { label: t("address.phone"),     key: "phone",    placeholder: t("address.phonePlaceholder"),    type: "tel"  },
                { label: t("address.city"),      key: "city",     placeholder: t("address.cityPlaceholder"),     type: "text" },
                { label: t("address.district"),  key: "district", placeholder: t("address.districtPlaceholder"), type: "text" },
                { label: t("address.line"),      key: "line1",    placeholder: t("address.linePlaceholder"),     type: "text" },
              ].map((f) => (
                <div key={f.key}>
                  <label className="text-xs text-[var(--text-tertiary)] block mb-1">{f.label}</label>
                  <input
                    type={f.type}
                    placeholder={f.placeholder}
                    value={(address as any)[f.key]}
                    onChange={(e) => setAddress({ ...address, [f.key]: e.target.value })}
                    className="w-full h-11 px-3.5 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)]"
                  />
                </div>
              ))}
              {payError && (
                <div className="text-sm text-red-500 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-xl px-4 py-3">
                  {payError}
                </div>
              )}
            </div>
          )}

          {/* STEP: PAYMENT */}
          {step === "payment" && (
            <div className="flex flex-col gap-4 px-5 py-5">
              <div className="flex flex-col gap-2">
                <h3 className="font-semibold tracking-tight text-[var(--text-primary)]">{t("delivery.title")}</h3>
                <div className="grid grid-cols-4 gap-2">
                  {DELIVERY_OPTIONS.map((d) => {
                    const active = deliveryDays === d;
                    const rush = d === null ? 0 : rushSurchargeRate(d);
                    return (
                      <button
                        key={d ?? "std"}
                        type="button"
                        onClick={() => selectDelivery(d)}
                        className={`rounded-xl border px-2 py-2.5 text-xs transition-colors ${d === null ? "col-span-2" : ""} ${
                          active ? "border-[#FF6B35] bg-[rgba(255,107,53,0.08)] text-[var(--text-primary)] font-medium ring-1 ring-[#FF6B35]"
                                 : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"}`}
                      >
                        <div>{d === null ? t("delivery.standard") : t("delivery.days", { days: d })}</div>
                        {rush > 0 && <div className="text-[10px] text-[#FF6B35]">{t("delivery.rush", { percent: Math.round(rush * 100) })}</div>}
                      </button>
                    );
                  })}
                  {deliveryDays !== null && !DELIVERY_OPTIONS.includes(deliveryDays) && (
                    <button type="button" className="rounded-lg border px-1.5 py-2 text-xs border-[#FF6B35] bg-[rgba(255,107,53,0.08)] text-[var(--text-primary)] font-medium">
                      {t("delivery.days", { days: deliveryDays })}
                    </button>
                  )}
                </div>
                <p className="text-xs text-[var(--text-tertiary)]">
                  {scheduled ? t("delivery.scheduledHint") : t("delivery.standardHint")}
                </p>
                {quote.state === "loading" && (
                  <div className="text-xs text-[var(--text-tertiary)] flex items-center gap-2">
                    <div className="w-3 h-3 border-2 border-[var(--border)] border-t-[#FF6B35] rounded-full animate-spin" /> {t("delivery.quoting")}
                  </div>
                )}
                {scheduledQuote && (
                  <div className="text-xs text-[#10B981] flex flex-col gap-0.5">
                    {dueDate && <span>{t("delivery.due", { date: dueDate })}</span>}
                    {scheduledQuote.rushRate > 0 && <span className="text-[var(--text-tertiary)]">{t("delivery.rushLine", { percent: Math.round(scheduledQuote.rushRate * 100) })}</span>}
                  </div>
                )}
                {quote.state === "error" && (
                  <div className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2 flex flex-col gap-1.5">
                    <span>
                      {quote.code === "DELIVERY_NOT_FEASIBLE" && quote.earliest
                        ? t("delivery.notFeasible", { days: quote.days, earliest: quote.earliest })
                        : quote.code === "NO_ELIGIBLE_PRINTER" || quote.code === "DELIVERY_NOT_FEASIBLE" ? t("delivery.noPrinter")
                        : quote.code === "GEOMETRY_MISSING" ? t("delivery.geometryMissing")
                        : t("delivery.failed")}
                    </span>
                    {quote.earliest && quote.earliest !== quote.days && (
                      <button type="button" onClick={() => selectDelivery(quote.earliest)} className="self-start text-[#FF6B35] font-medium hover:underline">
                        {t("delivery.useEarliest", { days: quote.earliest })}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <h3 className="font-semibold tracking-tight text-[var(--text-primary)]">{t("payment.title")}</h3>
              <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-4 flex flex-col gap-2 text-sm tabular-nums">
                {items.map((item, idx) => (
                  <div key={item.cartItemId} className="flex justify-between text-[var(--text-secondary)]">
                    <span className="truncate max-w-[200px]">{item.modelTitle} ({item.material}){cartItemQuantity(item) > 1 ? ` ×${cartItemQuantity(item)}` : ""}</span>
                    <span className="shrink-0 ml-2">{formatPrice(lineTotal(idx, item.itemTotal), locale)}</span>
                  </div>
                ))}
                <div className="border-t border-[var(--border)] pt-2 mt-1 flex flex-col gap-1.5">
                  <div className="flex justify-between text-[var(--text-secondary)]">
                    <span>{scheduledQuote && scheduledQuote.parcels > 1 ? `${t("payment.shipping")} · ${t("delivery.parcels", { count: scheduledQuote.parcels })}` : t("payment.shipping")}</span>
                    <span>{formatPrice(shippingTotal, locale)}</span>
                  </div>
                  <div className="flex justify-between items-baseline font-semibold text-[var(--text-primary)] pt-2 border-t border-[var(--border)]">
                    <span>{t("payment.total")}</span>
                    <span className="text-xl tracking-tight">{formatPrice(payTotal, locale)}</span>
                  </div>
                </div>
              </div>

              <div className="bg-[var(--bg-secondary)] rounded-xl p-3 flex items-center gap-2 text-xs text-[var(--text-tertiary)]">
                <Shield size={14} className="text-[#10B981] shrink-0" />
                {t("payment.security")}
              </div>

              {payError && (
                <div className="text-sm text-red-500 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-xl px-4 py-3">
                  {payError}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="border-t border-[var(--border)] px-5 py-4 flex flex-col gap-3">

            {/* Fiyat özeti (ödeme adımında içerikte ayrıntılısı var → tekrar etme) */}
            {step !== "payment" && <div className="flex flex-col gap-1.5 text-sm tabular-nums">
              {items.map((item, idx) => (
                <div key={item.cartItemId} className="flex justify-between text-[var(--text-secondary)]">
                  <span className="truncate max-w-[220px]">{item.modelTitle}{cartItemQuantity(item) > 1 ? ` ×${cartItemQuantity(item)}` : ""}</span>
                  <span className="shrink-0 ml-2">{formatPrice(lineTotal(idx, item.itemTotal), locale)}</span>
                </div>
              ))}
              <div className="flex justify-between text-[var(--text-secondary)] pt-1 border-t border-[var(--border)]">
                <span>{t("payment.shipping")}</span>
                <span>{formatPrice(scheduledQuote ? scheduledQuote.shipping : SHIPPING_COST_TL, locale)}</span>
              </div>
              <div className="flex justify-between items-baseline font-semibold text-[var(--text-primary)] pt-2 border-t border-[var(--border)]">
                <span>{t("payment.total")}</span>
                <span className="text-lg tracking-tight">{formatPrice(payTotal, locale)}</span>
              </div>
            </div>}

            <div className="flex gap-3">
              {[
                { icon: Shield, text: t("footer.safe") },
                { icon: Camera, text: t("footer.photoQc") },
              ].map((b) => (
                <div key={b.text} className="flex items-center gap-1 text-xs text-[var(--text-tertiary)]">
                  <b.icon size={11} className="text-[#10B981]" /> {b.text}
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              {step !== "cart" && (
                <button
                  onClick={() => { setPayError(""); setStep(step === "payment" ? "address" : "cart"); }}
                  className="flex-1 h-11 rounded-xl border border-[var(--border-strong)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] transition-colors"
                >
                  {t("buttons.back")}
                </button>
              )}
              {step === "cart" && (
                <button
                  onClick={() => setStep("address")}
                  className="flex-1 h-11 rounded-xl bg-[#FF6B35] text-white text-sm font-medium hover:bg-[#e85e2a] transition-colors"
                >
                  {t("buttons.order")}
                </button>
              )}
              {step === "address" && (
                <button
                  onClick={() => {
                    if (!address.name || !address.city || !address.line1) {
                      setPayError(t("address.requiredFields"));
                      return;
                    }
                    setPayError("");
                    setStep("payment");
                    if (deliveryDays !== null) selectDelivery(deliveryDays);
                  }}
                  className="flex-1 h-11 rounded-xl bg-[#FF6B35] text-white text-sm font-medium hover:bg-[#e85e2a] transition-colors"
                >
                  {t("buttons.toPayment")}
                </button>
              )}
              {step === "payment" && (
                <button
                  onClick={handlePayment}
                  disabled={paying || !canPay}
                  className="flex-1 h-11 rounded-xl bg-[#FF6B35] text-white text-sm font-medium hover:bg-[#e85e2a] disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                >
                  {paying ? (
                    <><div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> {t("buttons.paying")}</>
                  ) : t("buttons.pay")}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
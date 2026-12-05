"use client";
import { useState } from "react";
import { CalendarClock, CheckCircle2, AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCartStore } from "@/lib/cart";

type QuoteResponse =
  | { ok: true; deliveryDays: number; printers: number; parcels: number; plates: number }
  | { ok: false; reason: "GEOMETRY_MISSING" | "DEADLINE_TOO_SHORT" | "NO_ELIGIBLE_PRINTER" | "INSUFFICIENT_CAPACITY"; earliestDeliveryDays?: number | null; minDays?: number }
  | { error: string };

const DAY_OPTIONS = [3, 5, 7, 10, 14, 21];

/** Ürün sayfasında: "N adet, D günde, şehrime yetişir mi?" — `/api/quote` (yazıcı kapasitesine göre plan). */
export function DeliveryCheck(props: { modelId: string; material: string; scale: string; infill: string; quantity: number }) {
  const t = useTranslations("modelDetail.deliveryCheck");
  const savedCity = useCartStore((s) => s.address.city);
  const [days, setDays] = useState(7);
  const [city, setCity] = useState(savedCity ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<QuoteResponse | null>(null);

  async function check() {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...props, deliveryDays: days, city: city.trim() || null }),
      });
      setResult(await res.json());
    } catch {
      setResult({ error: "NETWORK" });
    } finally {
      setBusy(false);
    }
  }

  const input = "h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35]";

  let message: { ok: boolean; text: string } | null = null;
  if (result) {
    if ("error" in result) message = { ok: false, text: t("error") };
    else if (result.ok) message = { ok: true, text: t("feasible", { quantity: props.quantity, days: result.deliveryDays, printers: result.printers, parcels: result.parcels }) };
    else if (result.reason === "GEOMETRY_MISSING") message = { ok: false, text: t("geometryMissing") };
    else if (result.reason === "NO_ELIGIBLE_PRINTER") message = { ok: false, text: t("noPrinter") };
    else if (result.reason === "DEADLINE_TOO_SHORT") message = { ok: false, text: t("tooShort", { min: result.minDays ?? 3 }) };
    else message = { ok: false, text: result.earliestDeliveryDays ? t("earliest", { days: result.earliestDeliveryDays }) : t("noCapacity") };
  }

  return (
    <div className="border border-[var(--border)] rounded-2xl p-4 flex flex-col gap-3">
      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-tertiary)]">
        <CalendarClock size={13} className="text-[#FF6B35]" /> {t("title")}
      </div>
      <div className="flex flex-wrap gap-2 items-end">
        <label className="text-xs text-[var(--text-tertiary)] flex flex-col gap-1">
          {t("days")}
          <select value={days} onChange={(e) => { setDays(Number(e.target.value)); setResult(null); }} className={input}>
            {DAY_OPTIONS.map((d) => <option key={d} value={d}>{t("dayOption", { d })}</option>)}
          </select>
        </label>
        <label className="text-xs text-[var(--text-tertiary)] flex flex-col gap-1 flex-1 min-w-[120px]">
          {t("city")}
          <input value={city} maxLength={80} placeholder={t("cityPlaceholder")} onChange={(e) => { setCity(e.target.value); setResult(null); }} className={input} />
        </label>
        <button type="button" onClick={check} disabled={busy}
          className="h-10 px-4 rounded-xl border border-[#FF6B35] text-[#FF6B35] text-sm font-medium hover:bg-[rgba(255,107,53,0.08)] disabled:opacity-50">
          {busy ? "…" : t("check")}
        </button>
      </div>
      {message && (
        <div className={`text-xs flex items-start gap-1.5 ${message.ok ? "text-[#10B981]" : "text-amber-600"}`}>
          {message.ok ? <CheckCircle2 size={14} className="shrink-0" /> : <AlertTriangle size={14} className="shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">{t("note")}</p>
    </div>
  );
}

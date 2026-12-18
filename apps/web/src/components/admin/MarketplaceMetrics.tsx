"use client";

import { useTranslations } from "next-intl";
import { formatPrice } from "@/lib/utils";

/** `admin_marketplace_metrics()` çıktısı (migration 026). Sayılar PostgREST'ten string de gelebilir → Number(). */
export interface MarketplaceMetricsData {
  days: number;
  delivered_orders: number;
  delivered_gmv: number | string;
  payouts: number | string;
  platform_net: number | string;
  take_rate: number | string | null;
  auto_confirmed: number;
  buyer_confirmed: number;
  shipped_orders: number;
  on_time_orders: number;
  disputed_orders: number;
  open_disputes: number;
  printers: {
    printer_id: string;
    name: string;
    jobs: number;
    avg_hours_to_ship: number | string | null;
    with_target: number;
    on_time: number;
  }[];
}

function pct(part: number, whole: number): string {
  return whole > 0 ? `%${Math.round((part / whole) * 100)}` : "—";
}

export function MarketplaceMetrics({ data }: { data: MarketplaceMetricsData | null }) {
  const t = useTranslations("admin.marketplace");

  if (!data) {
    return (
      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5 text-xs text-[var(--text-tertiary)]">
        {t("unavailable")}
      </div>
    );
  }

  const takeRate = data.take_rate == null ? null : Number(data.take_rate);
  const confirmed = Number(data.auto_confirmed) + Number(data.buyer_confirmed);
  const cards = [
    { label: t("deliveredGmv"), value: formatPrice(Number(data.delivered_gmv)), hint: t("deliveredOrders", { count: data.delivered_orders }) },
    { label: t("platformNet"),  value: formatPrice(Number(data.platform_net)),  hint: t("payouts", { amount: formatPrice(Number(data.payouts)) }) },
    { label: t("takeRate"),     value: takeRate == null ? "—" : `%${(takeRate * 100).toFixed(1)}`, hint: t("takeRateHint") },
    { label: t("onTime"),       value: pct(Number(data.on_time_orders), Number(data.shipped_orders)), hint: t("onTimeHint", { onTime: data.on_time_orders, shipped: data.shipped_orders }) },
    { label: t("disputeRate"),  value: pct(Number(data.disputed_orders), Number(data.shipped_orders)), hint: t("disputeHint", { open: data.open_disputes }) },
    { label: t("autoConfirmed"), value: pct(Number(data.auto_confirmed), confirmed), hint: t("autoConfirmedHint", { auto: data.auto_confirmed, buyer: data.buyer_confirmed }) },
  ];

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-medium text-[var(--text-primary)]">{t("title", { days: data.days })}</h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-4">
            <div className="text-xl font-semibold mb-1 text-[var(--text-primary)]">{c.value}</div>
            <div className="text-xs text-[var(--text-secondary)]">{c.label}</div>
            <div className="text-[11px] text-[var(--text-tertiary)] mt-1">{c.hint}</div>
          </div>
        ))}
      </div>

      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5">
        <h4 className="text-sm font-medium text-[var(--text-primary)] mb-3">{t("printersTitle")}</h4>
        {data.printers.length === 0 ? (
          <p className="text-xs text-[var(--text-tertiary)]">{t("noPrinters")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[var(--text-tertiary)]">
                  <th className="py-1.5 pr-3 font-normal">{t("colPrinter")}</th>
                  <th className="py-1.5 pr-3 font-normal text-right">{t("colJobs")}</th>
                  <th className="py-1.5 pr-3 font-normal text-right">{t("colAvgHours")}</th>
                  <th className="py-1.5 font-normal text-right">{t("colOnTime")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {data.printers.map((p) => (
                  <tr key={p.printer_id} className="text-[var(--text-primary)]">
                    <td className="py-2 pr-3">{p.name}</td>
                    <td className="py-2 pr-3 text-right">{p.jobs}</td>
                    <td className="py-2 pr-3 text-right">{p.avg_hours_to_ship == null ? "—" : Number(p.avg_hours_to_ship).toFixed(1)}</td>
                    <td className="py-2 text-right">
                      {Number(p.with_target) > 0 ? `${pct(Number(p.on_time), Number(p.with_target))} (${p.on_time}/${p.with_target})` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

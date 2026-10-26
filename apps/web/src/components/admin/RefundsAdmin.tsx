"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";

interface PendingRefund {
  id: string;
  created_at: string;
  total_amount: number;
  cancel_reason: string | null;
  recipient_name: string | null;
}

/**
 * İade bekleyen siparişler: tasarımcı hesabı silinince iptal edilenler, eksik tutar tahsil edilenler,
 * iptal edildikten sonra ödemesi gelenler. "İade et" → PayTR iade API'si (/api/admin/orders/refund).
 */
export function RefundsAdmin() {
  const t = useTranslations("refunds");
  const [orders, setOrders]   = useState<PendingRefund[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy]       = useState<string | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/orders/refund-pending");
    if (res.ok) setOrders((await res.json()).orders ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function refund(o: PendingRefund) {
    const custom = amounts[o.id]?.trim();
    const amount = custom ? Number(custom.replace(",", ".")) : o.total_amount;
    if (!window.confirm(t("confirm", { amount: amount.toFixed(2) }))) return;

    setBusy(o.id);
    setMessage(null);
    const res = await fetch("/api/admin/orders/refund", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: o.id, ...(custom ? { amountTL: amount } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    setMessage(res.ok ? (data.warning ?? t("done")) : `${t("failed")}: ${data.error ?? res.status}`);
    await load();
  }

  const reason = (r: string | null) =>
    r === "designer_account_deleted" || r === "amount_mismatch" || r === "paid_after_cancel" ? t(`reasons.${r}`) : t("reasons.other");

  if (loading) return <div className="text-center py-16 text-sm text-[var(--text-tertiary)]">…</div>;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-[var(--text-tertiary)]">{t("hint")}</p>
      {message && <div className="text-sm bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl px-4 py-3">{message}</div>}
      {orders.length === 0 ? (
        <p className="text-sm text-[var(--text-tertiary)] py-6">{t("empty")}</p>
      ) : (
        orders.map((o) => (
          <div key={o.id} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-xl px-4 py-3 flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[200px]">
              <div className="text-sm font-medium text-[var(--text-primary)]">
                #{o.id.slice(0, 8).toUpperCase()} · ₺{Number(o.total_amount).toFixed(2)}
              </div>
              <div className="text-xs text-[var(--text-tertiary)]">
                {o.recipient_name ?? "—"} · {new Date(o.created_at).toLocaleDateString()} · {reason(o.cancel_reason)}
              </div>
            </div>
            <input
              value={amounts[o.id] ?? ""}
              onChange={(e) => setAmounts((a) => ({ ...a, [o.id]: e.target.value }))}
              placeholder={t("amountPlaceholder")}
              inputMode="decimal"
              className="w-32 px-3 py-2 text-sm bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg outline-none focus:border-[#FF6B35]"
            />
            <button
              type="button"
              onClick={() => refund(o)}
              disabled={busy === o.id}
              className="text-sm px-4 py-2 bg-[#FF6B35] text-white rounded-lg hover:bg-[#e85e2a] disabled:opacity-60 transition-colors"
            >
              {busy === o.id ? "…" : t("button")}
            </button>
          </div>
        ))
      )}
    </div>
  );
}

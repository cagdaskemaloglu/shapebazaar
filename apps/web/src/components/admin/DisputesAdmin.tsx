"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { formatPrice } from "@/lib/utils";

interface Dispute {
  id: string;
  order_id: string;
  reason: string;
  description: string;
  status: "open" | "resolved" | "rejected";
  admin_note: string | null;
  created_at: string;
  photos: string[];
  order: { status: string; total_amount: number; recipient_name: string | null; city: string | null; refund_pending: boolean | null } | null;
}

/**
 * Alıcı "Sorun bildir" kuyruğu (024). Açık bildirim varken sipariş otomatik teslim alınmaz (kazanç dağıtılmaz).
 * "Çözüldü" / "Reddet" yalnız bildirimi kapatır; para iadesi gerekiyorsa Siparişler sekmesindeki iade akışı kullanılır.
 */
export function DisputesAdmin({ locale }: { locale: string }) {
  const t = useTranslations("disputesAdmin");
  const tr = useTranslations("dispute.reasons");
  const tStatus = useTranslations("status");
  const [rows, setRows] = useState<Dispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/disputes");
    if (res.ok) setRows((await res.json()).disputes ?? []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function resolve(row: Dispute, action: "resolved" | "rejected") {
    if (!window.confirm(t(action === "resolved" ? "confirmResolve" : "confirmReject"))) return;
    setBusy(row.id);
    setMessage(null);
    const res = await fetch("/api/admin/disputes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id, action, note: notes[row.id] ?? "" }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    setMessage(res.ok ? t("done") : data.code === "NOTE_REQUIRED" ? t("noteRequired") : `${t("failed")}: ${data.code ?? res.status}`);
    await load();
  }

  if (loading) return <div className="text-center py-16 text-sm text-[var(--text-tertiary)]">…</div>;
  const open = rows.filter((r) => r.status === "open");
  const closed = rows.filter((r) => r.status !== "open").slice(0, 30);
  const date = (s: string) => new Date(s).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-GB");

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-[var(--text-tertiary)]">{t("hint")}</p>
      {message && <div className="text-sm bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl px-4 py-3">{message}</div>}
      {open.length === 0 && <div className="text-center py-12 text-sm text-[var(--text-tertiary)]">{t("empty")}</div>}

      {open.map((r) => (
        <div key={r.id} className="border border-[var(--border)] rounded-xl p-4 flex flex-col gap-2">
          <div className="text-sm font-medium text-[var(--text-primary)]">
            <a href={`/${locale}/orders/${r.order_id}`} target="_blank" rel="noreferrer" className="font-mono hover:underline">#{r.order_id.slice(0, 8).toUpperCase()}</a>
            <span className="ml-2 font-normal">{tr(r.reason)}</span>
          </div>
          <div className="text-xs text-[var(--text-tertiary)]">
            {r.order ? `${tStatus(r.order.status)} · ${formatPrice(r.order.total_amount, locale)} · ${r.order.recipient_name ?? "—"}${r.order.city ? `, ${r.order.city}` : ""}` : "—"}
            {" · "}{date(r.created_at)}
            {r.order?.refund_pending && <span className="ml-2 text-amber-600">{t("refundPending")}</span>}
          </div>
          <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{r.description}</p>
          {r.photos.length > 0 && (
            <div className="flex gap-2 flex-wrap">
              {r.photos.map((src, i) => (
                <a key={i} href={src} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- süreli imzalı adres, next/image optimizasyonu istenmez */}
                  <img src={src} alt="" className="w-24 h-24 object-cover rounded-lg border border-[var(--border)]" />
                </a>
              ))}
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-2 mt-1">
            <input value={notes[r.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))} placeholder={t("notePlaceholder")}
              className="flex-1 h-9 px-3 text-sm rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35]" />
            <button disabled={busy === r.id} onClick={() => resolve(r, "resolved")}
              className="h-9 px-4 rounded-lg bg-[#10B981] text-white text-sm font-medium disabled:opacity-40">{t("resolve")}</button>
            <button disabled={busy === r.id} onClick={() => resolve(r, "rejected")}
              className="h-9 px-4 rounded-lg border border-[var(--border)] text-sm text-[var(--text-primary)] disabled:opacity-40">{t("reject")}</button>
          </div>
        </div>
      ))}

      {closed.length > 0 && (
        <div className="mt-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">{t("recent")}</div>
          <div className="flex flex-col divide-y divide-[var(--border)] border border-[var(--border)] rounded-xl">
            {closed.map((r) => (
              <div key={r.id} className="px-4 py-2.5 text-xs flex flex-wrap gap-x-3 gap-y-1 text-[var(--text-secondary)]">
                <span className={r.status === "resolved" ? "text-[#10B981] font-medium" : "text-[var(--text-tertiary)]"}>{t(`statusLabels.${r.status}`)}</span>
                <span className="font-mono text-[var(--text-primary)]">#{r.order_id.slice(0, 8).toUpperCase()}</span>
                <span>{tr(r.reason)}</span>
                {r.admin_note && <span className="text-[var(--text-tertiary)]">“{r.admin_note}”</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

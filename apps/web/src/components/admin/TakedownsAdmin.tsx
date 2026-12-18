"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";

interface Takedown {
  id: string;
  model_id: string | null;
  model_title: string | null;
  designer_name: string;
  designer_strikes: number;
  reporter_name: string;
  reporter_email: string;
  reporter_role: string;
  reason: string;
  original_url: string | null;
  description: string;
  status: "open" | "removed" | "rejected";
  admin_note: string | null;
  created_at: string;
}

/**
 * Şikâyet (bildirim-kaldırma) kuyruğu. "Kaldır" → model yayından iner (resolve_takedown, tek işlem);
 * tasarımcının kaldırılmış şikâyet sayısı tekrar ihlal kararına yardım için gösterilir.
 */
export function TakedownsAdmin({ locale }: { locale: string }) {
  const t = useTranslations("takedownsAdmin");
  const [rows, setRows] = useState<Takedown[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/takedowns");
    if (res.ok) setRows((await res.json()).takedowns ?? []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function resolve(row: Takedown, action: "remove" | "reject") {
    if (!window.confirm(t(action === "remove" ? "confirmRemove" : "confirmReject"))) return;
    setBusy(row.id);
    setMessage(null);
    const res = await fetch("/api/admin/takedowns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id, action, note: notes[row.id] ?? "" }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    setMessage(res.ok ? t("done") : `${t("failed")}: ${data.error ?? res.status}`);
    await load();
  }

  if (loading) return <div className="text-center py-16 text-sm text-[var(--text-tertiary)]">…</div>;
  const open = rows.filter((r) => r.status === "open");
  const closed = rows.filter((r) => r.status !== "open").slice(0, 30);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-[var(--text-tertiary)]">{t("hint")}</p>
      {message && <div className="text-sm bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl px-4 py-3">{message}</div>}
      {open.length === 0 && <div className="text-center py-12 text-sm text-[var(--text-tertiary)]">{t("empty")}</div>}

      {open.map((r) => (
        <div key={r.id} className="border border-[var(--border)] rounded-xl p-4 flex flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-[var(--text-primary)]">
                {r.model_id
                  ? <a href={`/${locale}/models/${r.model_id}`} target="_blank" rel="noreferrer" className="hover:underline">{r.model_title ?? "—"}</a>
                  : r.model_title ?? "—"}
                <span className="ml-2 text-xs font-normal text-[var(--text-tertiary)]">{r.designer_name}</span>
                {r.designer_strikes > 0 && (
                  <span className="ml-2 text-[10px] font-mono uppercase tracking-wider text-red-500">{t("strikes", { n: r.designer_strikes })}</span>
                )}
              </div>
              <div className="text-xs text-[var(--text-tertiary)] mt-0.5">
                {t(`reasons.${r.reason}`)} · {r.reporter_name} ({t(`roles.${r.reporter_role}`)}) · {r.reporter_email} · {new Date(r.created_at).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-GB")}
              </div>
            </div>
          </div>
          <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{r.description}</p>
          {r.original_url && (
            <a href={r.original_url} target="_blank" rel="noreferrer nofollow" className="text-xs text-[#FF6B35] inline-flex items-center gap-1 hover:underline break-all">
              <ExternalLink size={12} /> {r.original_url}
            </a>
          )}
          <div className="flex flex-col sm:flex-row gap-2 mt-1">
            <input value={notes[r.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))} placeholder={t("notePlaceholder")}
              className="flex-1 h-9 px-3 text-sm rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35]" />
            <button disabled={busy === r.id} onClick={() => resolve(r, "remove")}
              className="h-9 px-4 rounded-lg bg-red-500 text-white text-sm font-medium disabled:opacity-40">{t("remove")}</button>
            <button disabled={busy === r.id} onClick={() => resolve(r, "reject")}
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
                <span className={r.status === "removed" ? "text-red-500 font-medium" : "text-[var(--text-tertiary)]"}>{t(`status.${r.status}`)}</span>
                <span className="text-[var(--text-primary)]">{r.model_title ?? "—"}</span>
                <span>{t(`reasons.${r.reason}`)}</span>
                {r.admin_note && <span className="text-[var(--text-tertiary)]">“{r.admin_note}”</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

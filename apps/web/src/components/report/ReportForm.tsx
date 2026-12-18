"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle, ShieldAlert } from "lucide-react";
import { TAKEDOWN_REASONS, TAKEDOWN_ROLES } from "@/lib/takedown";

const input =
  "w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors";

/** Tek sayfa şikâyet formu (telif / marka / yasaklı ürün). Kayıt sunucuda doğrulanır (/api/takedown). */
export function ReportForm({ initialModelId }: { initialModelId: string }) {
  const t = useTranslations("report");
  const [f, setF] = useState({
    modelId: initialModelId, reporterName: "", reporterEmail: "", reporterRole: "owner", reason: "copyright",
    originalUrl: "", description: "", sworn: false, website: "",
  });
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/takedown", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f),
      });
      if (res.ok) { setDone(true); return; }
      const data = await res.json().catch(() => ({}));
      const code = typeof data?.code === "string" ? data.code : "";
      setError(t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.generic"));
    } catch {
      setError(t("errors.generic"));
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div className="text-center py-16">
        <CheckCircle size={40} className="text-[#10B981] mx-auto mb-4" />
        <h1 className="text-xl font-semibold text-[var(--text-primary)] mb-2">{t("doneTitle")}</h1>
        <p className="text-sm text-[var(--text-secondary)]">{t("doneDesc")}</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div>
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#FF6B35] mb-1 flex items-center gap-1.5">
          <ShieldAlert size={12} /> {t("eyebrow")}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">{t("title")}</h1>
        <p className="text-sm text-[var(--text-secondary)] mt-2 leading-relaxed">{t("intro")}</p>
      </div>

      {/* bal küpü: gerçek kullanıcı görmez */}
      <input type="text" name="website" value={f.website} onChange={(e) => set("website", e.target.value)}
        tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />

      <div>
        <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("modelId")}</label>
        <input className={input} value={f.modelId} onChange={(e) => set("modelId", e.target.value)} required
          placeholder="00000000-0000-0000-0000-000000000000" />
        <p className="text-xs text-[var(--text-tertiary)] mt-1">{t("modelIdHint")}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("name")}</label>
          <input className={input} value={f.reporterName} maxLength={100} required onChange={(e) => set("reporterName", e.target.value)} />
        </div>
        <div>
          <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("email")}</label>
          <input type="email" className={input} value={f.reporterEmail} maxLength={200} required onChange={(e) => set("reporterEmail", e.target.value)} />
        </div>
        <div>
          <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("role")}</label>
          <select className={input} value={f.reporterRole} onChange={(e) => set("reporterRole", e.target.value)}>
            {TAKEDOWN_ROLES.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("reason")}</label>
          <select className={input} value={f.reason} onChange={(e) => set("reason", e.target.value)}>
            {TAKEDOWN_REASONS.map((r) => <option key={r} value={r}>{t(`reasons.${r}`)}</option>)}
          </select>
        </div>
      </div>

      <div>
        <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("originalUrl")}</label>
        <input type="url" className={input} value={f.originalUrl} maxLength={500} placeholder="https://"
          onChange={(e) => set("originalUrl", e.target.value)} />
      </div>

      <div>
        <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("description")}</label>
        <textarea value={f.description} maxLength={5000} required rows={6} onChange={(e) => set("description", e.target.value)}
          className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors" />
      </div>

      <label className="flex items-start gap-2.5 cursor-pointer">
        <input type="checkbox" checked={f.sworn} onChange={(e) => set("sworn", e.target.checked)} className="w-4 h-4 mt-0.5 accent-[#FF6B35] shrink-0" />
        <span className="text-sm text-[var(--text-secondary)] leading-relaxed">{t("sworn")}</span>
      </label>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <button type="submit" disabled={sending || !f.sworn}
        className="h-11 rounded-xl bg-[#FF6B35] text-white text-sm font-semibold hover:bg-[#e85e2a] disabled:opacity-40 disabled:cursor-not-allowed transition-all">
        {sending ? t("sending") : t("submit")}
      </button>
      <p className="text-xs text-[var(--text-tertiary)] leading-relaxed">{t("privacyNote")}</p>
    </form>
  );
}

"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Loader2 } from "lucide-react";
import { DISPUTE_MAX_PHOTOS, DISPUTE_MAX_PHOTO_BYTES, DISPUTE_PHOTO_TYPES, DISPUTE_REASONS } from "@/lib/disputes";

interface Dispute { id: string; reason: string; status: "open" | "resolved" | "rejected"; admin_note: string | null; created_at: string }

/**
 * Sipariş sayfasında "Sorun bildir" (024): tek sayfa form (neden + açıklama + en çok 4 fotoğraf).
 * Açık bildirim varken sipariş otomatik teslim alınmaz; durum ve admin notu burada görünür.
 */
export function DisputeSection({ orderId, canReport, locale }: { orderId: string; canReport: boolean; locale: string }) {
  const t = useTranslations("dispute");
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>("damaged");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/orders/dispute?orderId=${orderId}`).catch(() => null);
    if (res?.ok) setDisputes((await res.json()).disputes ?? []);
  }, [orderId]);
  useEffect(() => { load(); }, [load]);

  const active = disputes.find((d) => d.status === "open");
  const last = disputes[0];

  function pickPhotos(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length > DISPUTE_MAX_PHOTOS) return setError(t("errors.TOO_MANY_PHOTOS"));
    if (files.some((f) => !DISPUTE_PHOTO_TYPES[f.type])) return setError(t("errors.INVALID_PHOTO_TYPE"));
    if (files.some((f) => f.size > DISPUTE_MAX_PHOTO_BYTES)) return setError(t("errors.PHOTO_TOO_LARGE"));
    setError(null);
    setPhotos(files);
  }

  async function submit() {
    if (description.trim().length < 10) return setError(t("errors.INVALID_DESCRIPTION"));
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.append("orderId", orderId);
    fd.append("reason", reason);
    fd.append("description", description);
    for (const p of photos) fd.append("photos", p);
    const res = await fetch("/api/orders/dispute", { method: "POST", body: fd }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) {
      const known = ["INVALID_REASON", "INVALID_DESCRIPTION", "TOO_MANY_PHOTOS", "INVALID_PHOTO_TYPE", "PHOTO_TOO_LARGE", "DISPUTE_EXISTS", "NOT_ALLOWED", "RATE_LIMITED"];
      return setError(t(`errors.${known.includes(data.code) ? data.code : "generic"}`));
    }
    setOpen(false);
    setDescription("");
    setPhotos([]);
    await load();
  }

  if (!canReport && !last) return null;
  const fieldCls = "w-full px-3 py-2 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35]";

  return (
    <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-4 mb-4">
      <h2 className="text-sm font-medium text-[var(--text-primary)] mb-2 flex items-center gap-2">
        <AlertTriangle size={14} className="text-amber-500" /> {t("title")}
      </h2>

      {last && (
        <div className="text-xs text-[var(--text-secondary)] mb-3">
          <span className="font-medium">{t(`statusLabels.${last.status}`)}</span>
          {" · "}{t(`reasons.${last.reason}`)}
          {" · "}{new Date(last.created_at).toLocaleDateString(locale === "en" ? "en-GB" : "tr-TR")}
          {last.admin_note && <div className="mt-1 text-[var(--text-tertiary)]">{t("adminNote")}: {last.admin_note}</div>}
          {active && <div className="mt-1 text-[var(--text-tertiary)]">{t("openHint")}</div>}
        </div>
      )}

      {canReport && !active && !open && (
        <>
          <p className="text-xs text-[var(--text-tertiary)] mb-3">{t("desc")}</p>
          <button onClick={() => setOpen(true)}
            className="text-sm font-medium px-4 py-2 rounded-xl border border-[var(--border)] text-[var(--text-primary)] hover:border-[#FF6B35]">
            {t("open")}
          </button>
        </>
      )}

      {canReport && !active && open && (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs text-[var(--text-tertiary)]">
            {t("reason")}
            <select value={reason} onChange={(e) => setReason(e.target.value)} className={fieldCls}>
              {DISPUTE_REASONS.map((r) => <option key={r} value={r}>{t(`reasons.${r}`)}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--text-tertiary)]">
            {t("description")}
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={2000}
              placeholder={t("descriptionPlaceholder")} className={fieldCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--text-tertiary)]">
            {t("photos", { max: DISPUTE_MAX_PHOTOS })}
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => pickPhotos(e.target.files)}
              className="text-xs text-[var(--text-secondary)]" />
          </label>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button onClick={submit} disabled={busy}
              className="flex items-center gap-2 bg-[#FF6B35] text-white text-sm font-medium px-5 py-2.5 rounded-xl hover:bg-[#e85e2a] disabled:opacity-60">
              {busy && <Loader2 size={14} className="animate-spin" />} {t("submit")}
            </button>
            <button onClick={() => { setOpen(false); setError(null); }} disabled={busy}
              className="text-sm px-4 py-2.5 rounded-xl border border-[var(--border)] text-[var(--text-secondary)]">{t("cancel")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";
import { useState } from "react";
import { Ruler } from "lucide-react";
import { useTranslations } from "next-intl";

/** Admin: geometrisi hesaplanmamış modelleri 10'arlı gruplar hâlinde dosyadan hesaplatır (`/api/models/geometry`). */
export function GeometryBackfillButton() {
  const t = useTranslations("adminGeometry");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function run() {
    setBusy(true);
    let done = 0, failed = 0;
    try {
      for (let round = 0; round < 50; round++) {
        const res = await fetch("/api/models/geometry", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ backfill: true }),
        });
        const data = await res.json();
        if (!res.ok) { setStatus(t("error")); break; }
        for (const r of data.processed ?? []) { if (r.ok) done++; else failed++; }
        setStatus(t("progress", { done, failed, remaining: data.remaining }));
        if (!data.processed?.length || data.remaining === 0) break;
      }
    } catch {
      setStatus(t("error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3 flex-wrap">
      <button type="button" onClick={run} disabled={busy}
        className="h-9 px-3 flex items-center gap-1.5 rounded-lg border border-[var(--border)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] disabled:opacity-50">
        <Ruler size={14} /> {busy ? t("running") : t("button")}
      </button>
      {status && <span className="text-xs text-[var(--text-tertiary)]">{status}</span>}
    </div>
  );
}

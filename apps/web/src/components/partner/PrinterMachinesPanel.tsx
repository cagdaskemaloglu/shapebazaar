"use client";
import { useEffect, useState } from "react";
import { Trash2, Plus, Printer, BadgeCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { MATERIALS, printerCapacityFor, type PrinterCapacity } from "@shapebazaar/shared";
import { createClient } from "@/lib/supabase/client";

interface MachineRow {
  id: string;
  name: string;
  bed_x_mm: number; bed_y_mm: number; bed_z_mm: number;
  machine_count: number;
  materials: string[];
  daily_hours: number;
  is_active: boolean;
  verified: boolean;
}

/** Yaygın yazıcıların tabla ölçüleri (mm) — form kolaylığı; "Özel" ile elle girilir */
const PRESETS: { label: string; x: number; y: number; z: number }[] = [
  { label: "Bambu Lab X1 / P1 / A1", x: 256, y: 256, z: 256 },
  { label: "Bambu Lab A1 mini",      x: 180, y: 180, z: 180 },
  { label: "Prusa MK4 / MK3",        x: 250, y: 210, z: 220 },
  { label: "Creality Ender 3 / V3",  x: 220, y: 220, z: 250 },
  { label: "Creality K1 / K1C",      x: 220, y: 220, z: 250 },
  { label: "Creality K1 Max",        x: 300, y: 300, z: 300 },
];

/** Kapasite örneği: 40×40×30 mm, 20 g PLA parça, 3 günlük teslim (aynı şehir olmayan alıcı) */
const SAMPLE_PART = { x: 40, y: 40, z: 30, grams: 20, material: "PLA" };

const emptyForm = { name: "", preset: "0", x: "256", y: "256", z: "256", count: "1", hours: "16", materials: ["PLA"] as string[] };

/**
 * Yazıcı ortağının makine profili. Toplu siparişlerin hangi yazıcıya, kaç adet bölüneceği bu bilgiyle planlanır.
 * Yazma RLS ile yalnız kendi satırlarına (014); "doğrulandı" rozeti yalnız admin tarafından verilir.
 */
export function PrinterMachinesPanel({ userId }: { userId: string }) {
  const t = useTranslations("partnerMachines");
  const [rows, setRows] = useState<MachineRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const load = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let cancelled = false;
    createClient()
      .from("printer_machines")
      .select("id, name, bed_x_mm, bed_y_mm, bed_z_mm, machine_count, materials, daily_hours, is_active, verified")
      .eq("printer_id", userId)
      .order("created_at")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError(t("loadError"));
        setRows((data as MachineRow[]) ?? []);
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [userId, t, reloadKey]);

  function pickPreset(v: string) {
    const p = PRESETS[Number(v)];
    setForm((f) => (p ? { ...f, preset: v, x: String(p.x), y: String(p.y), z: String(p.z), name: f.name || p.label } : { ...f, preset: v }));
  }

  async function add() {
    setError("");
    const x = Number(form.x), y = Number(form.y), z = Number(form.z), count = Number(form.count), hours = Number(form.hours);
    const inRange = (n: number) => n >= 50 && n <= 2000;
    if (![x, y, z].every(inRange) || !(Number.isInteger(count) && count >= 1 && count <= 200) || !(hours > 0 && hours <= 24) || form.materials.length === 0) {
      setError(t("invalid"));
      return;
    }
    setSaving(true);
    const { error } = await createClient().from("printer_machines").insert({
      printer_id: userId, name: form.name.slice(0, 80),
      bed_x_mm: x, bed_y_mm: y, bed_z_mm: z, machine_count: count, daily_hours: hours, materials: form.materials,
    });
    setSaving(false);
    if (error) { setError(t("saveError")); return; }
    setForm(emptyForm);
    load();
  }

  async function remove(id: string) {
    if (!confirm(t("confirmDelete"))) return;
    await createClient().from("printer_machines").delete().eq("id", id);
    load();
  }

  async function toggle(row: MachineRow) {
    await createClient().from("printer_machines").update({ is_active: !row.is_active }).eq("id", row.id);
    load();
  }

  const active = rows.filter((r) => r.is_active);
  const capacity: PrinterCapacity = {
    printerId: userId,
    machines: active.map((r) => ({ bedX: r.bed_x_mm, bedY: r.bed_y_mm, bedZ: r.bed_z_mm, count: r.machine_count, materials: r.materials })),
    dailyHours: active.length ? Math.max(...active.map((r) => Number(r.daily_hours))) : undefined,
  };
  const sampleUnits = printerCapacityFor(capacity, SAMPLE_PART, 3, null).units;
  const totalMachines = active.reduce((s, r) => s + r.machine_count, 0);

  const input = "h-9 px-3 text-sm rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35]";

  return (
    <div className="flex flex-col gap-5">
      <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-4 text-sm text-[var(--text-secondary)]">
        <p>{t("intro")}</p>
        {totalMachines > 0 && (
          <p className="mt-2 text-[var(--text-primary)] font-medium">
            {t("capacitySample", { machines: totalMachines, units: sampleUnits })}
          </p>
        )}
      </div>

      {loading ? (
        <div className="text-sm text-[var(--text-tertiary)]">…</div>
      ) : rows.length === 0 ? (
        <div className="text-sm text-[var(--text-tertiary)]">{t("empty")}</div>
      ) : (
        <div className="flex flex-col gap-2">
          {rows.map((r) => (
            <div key={r.id} className={`flex items-center gap-3 border border-[var(--border)] rounded-xl p-3 ${r.is_active ? "" : "opacity-50"}`}>
              <Printer size={18} className="text-[#FF6B35] shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                  {r.name || t("unnamed")} ×{r.machine_count}
                  {r.verified && <BadgeCheck size={14} className="text-[#10B981]" aria-label={t("verified")} />}
                </div>
                <div className="text-xs text-[var(--text-tertiary)]">
                  {r.bed_x_mm}×{r.bed_y_mm}×{r.bed_z_mm} mm · {r.materials.join(", ")} · {t("hoursPerDay", { h: r.daily_hours })}
                </div>
              </div>
              <button type="button" onClick={() => toggle(r)} className="text-xs text-[var(--text-secondary)] hover:underline">
                {r.is_active ? t("deactivate") : t("activate")}
              </button>
              <button type="button" onClick={() => remove(r.id)} aria-label={t("delete")} className="text-[var(--text-tertiary)] hover:text-red-400">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="border border-[var(--border)] rounded-2xl p-4 flex flex-col gap-3">
        <div className="text-sm font-semibold text-[var(--text-primary)]">{t("addTitle")}</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs text-[var(--text-tertiary)] flex flex-col gap-1">
            {t("model")}
            <select value={form.preset} onChange={(e) => pickPreset(e.target.value)} className={input}>
              {PRESETS.map((p, i) => <option key={p.label} value={String(i)}>{p.label}</option>)}
              <option value="custom">{t("custom")}</option>
            </select>
          </label>
          <label className="text-xs text-[var(--text-tertiary)] flex flex-col gap-1">
            {t("name")}
            <input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} />
          </label>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {(["x", "y", "z"] as const).map((k) => (
            <label key={k} className="text-xs text-[var(--text-tertiary)] flex flex-col gap-1">
              {t(`bed_${k}`)}
              <input type="number" min={50} max={2000} value={form[k]}
                onChange={(e) => setForm({ ...form, [k]: e.target.value, preset: "custom" })} className={input} />
            </label>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-[var(--text-tertiary)] flex flex-col gap-1">
            {t("count")}
            <input type="number" min={1} max={200} value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} className={input} />
          </label>
          <label className="text-xs text-[var(--text-tertiary)] flex flex-col gap-1">
            {t("dailyHours")}
            <input type="number" min={1} max={24} value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} className={input} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {MATERIALS.map((m) => {
            const on = form.materials.includes(m);
            return (
              <button key={m} type="button"
                onClick={() => setForm({ ...form, materials: on ? form.materials.filter((x) => x !== m) : [...form.materials, m] })}
                className={`text-xs px-3 py-1.5 rounded-lg border ${on ? "border-[#FF6B35] bg-[rgba(255,107,53,0.08)] text-[#FF6B35]" : "border-[var(--border)] text-[var(--text-secondary)]"}`}>
                {m}
              </button>
            );
          })}
        </div>
        {error && <div className="text-sm text-red-500">{error}</div>}
        <button type="button" disabled={saving} onClick={add}
          className="self-start h-9 px-4 flex items-center gap-1.5 bg-[#FF6B35] text-white rounded-lg text-sm font-medium hover:bg-[#e85e2a] disabled:opacity-50">
          <Plus size={14} /> {t("add")}
        </button>
      </div>
    </div>
  );
}

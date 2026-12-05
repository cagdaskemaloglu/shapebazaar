import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ArrowRight, Upload, Hash, CalendarClock, Truck, Layers, ShieldCheck, Camera, Wallet, Printer, PenTool, Boxes,
} from "lucide-react";
import {
  VOLUME_DISCOUNT_TIERS, RUSH_SURCHARGE_TIERS, MIN_DELIVERY_DAYS, MAX_QUANTITY,
} from "@shapebazaar/shared";
import { ModelGrid } from "@/components/home/ModelGrid";

/**
 * Ana sayfa — toplu sipariş odaklı tanıtım (Aralık 2026).
 * Sunucu bileşeni; tek istemci parçası popüler modeller ızgarası (ModelGrid).
 * Fiyat tablosundaki oranlar fiyat motorunun sabitlerinden gelir (tek kaynak: packages/shared).
 */

const pct = (r: number) => Math.round(r * 100);

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#FF6B35] mb-4">{children}</div>
  );
}

export async function LandingPage({ locale }: { locale: string }) {
  const t = await getTranslations("landing");
  const L = (p: string) => `/${locale}${p}`;

  // Örnek plan (görsel; gerçek plan sepette sunucuda hesaplanır)
  const demo = [
    { city: t("demo.city1"), qty: 120, plates: 6, pct: 100 },
    { city: t("demo.city2"), qty: 100, plates: 5, pct: 72 },
    { city: t("demo.city3"), qty: 80,  plates: 4, pct: 45 },
  ];

  const steps = [
    { icon: Upload,        title: t("steps.s1Title"), desc: t("steps.s1Desc") },
    { icon: Hash,          title: t("steps.s2Title"), desc: t("steps.s2Desc") },
    { icon: Layers,        title: t("steps.s3Title"), desc: t("steps.s3Desc") },
    { icon: Truck,         title: t("steps.s4Title"), desc: t("steps.s4Desc") },
  ];

  const guarantees = [
    { icon: Camera,      title: t("trust.photoTitle"),  desc: t("trust.photoDesc") },
    { icon: ShieldCheck, title: t("trust.payTitle"),    desc: t("trust.payDesc") },
    { icon: CalendarClock, title: t("trust.planTitle"), desc: t("trust.planDesc") },
    { icon: Wallet,      title: t("trust.priceTitle"),  desc: t("trust.priceDesc") },
  ];

  const discountRows = [...VOLUME_DISCOUNT_TIERS].reverse();
  const rushRows = [...RUSH_SURCHARGE_TIERS];

  return (
    <div className="flex flex-col">
      {/* ── HERO ─────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-[var(--border)]">
        <div
          className="absolute inset-0 opacity-[0.04] dark:opacity-[0.06] pointer-events-none"
          style={{
            backgroundImage: "linear-gradient(var(--text-primary) 1px, transparent 1px), linear-gradient(90deg, var(--text-primary) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
            maskImage: "radial-gradient(ellipse at 30% 40%, black 30%, transparent 75%)",
            WebkitMaskImage: "radial-gradient(ellipse at 30% 40%, black 30%, transparent 75%)",
          }}
        />
        <div className="absolute -top-40 -left-40 w-[560px] h-[560px] rounded-full bg-[#FF6B35] opacity-[0.10] blur-[120px] pointer-events-none" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-16 sm:pt-24 pb-16 sm:pb-24 grid lg:grid-cols-[1.1fr_1fr] gap-12 lg:gap-16 items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-secondary)]/60 px-3 py-1 mb-6 text-xs text-[var(--text-secondary)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
              {t("hero.badge")}
            </div>
            <h1 className="text-[2.6rem] leading-[1.05] sm:text-6xl lg:text-[4.25rem] font-semibold tracking-[-0.035em] text-[var(--text-primary)]">
              {t("hero.title1")}{" "}
              <span className="text-[#FF6B35]">{t("hero.title2")}</span>
            </h1>
            <p className="mt-6 text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed max-w-xl">
              {t("hero.subtitle")}
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <Link href={L("/upload")}
                className="group inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-[#FF6B35] text-white text-sm font-medium hover:bg-[#e85e2a] transition-colors shadow-[0_8px_30px_-8px_rgba(255,107,53,0.6)]">
                <Upload size={16} /> {t("hero.ctaPrimary")}
                <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link href={L("/catalog")}
                className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl border border-[var(--border-strong)] text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors">
                {t("hero.ctaSecondary")}
              </Link>
            </div>
            <dl className="mt-10 grid grid-cols-3 gap-6 max-w-lg border-t border-[var(--border)] pt-6">
              {[
                { k: t("hero.stat1Value", { days: MIN_DELIVERY_DAYS }), v: t("hero.stat1Label") },
                { k: t("hero.stat2Value", { max: MAX_QUANTITY.toLocaleString(locale === "en" ? "en-US" : "tr-TR") }), v: t("hero.stat2Label") },
                { k: t("hero.stat3Value", { pct: pct(VOLUME_DISCOUNT_TIERS[0].rate) }), v: t("hero.stat3Label") },
              ].map((s) => (
                <div key={s.v}>
                  <dt className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">{s.k}</dt>
                  <dd className="mt-1 text-xs text-[var(--text-tertiary)] leading-snug">{s.v}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Örnek sipariş planı kartı */}
          <div className="relative">
            <div className="absolute -inset-4 rounded-[28px] bg-gradient-to-br from-[#FF6B35]/20 via-transparent to-[#10B981]/10 blur-2xl pointer-events-none" />
            <div className="relative rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-primary)]/80 backdrop-blur shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border)] bg-[var(--bg-secondary)]/50">
                <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-tertiary)]">{t("demo.label")}</span>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#10B981]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" /> {t("demo.status")}
                </span>
              </div>
              <div className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm text-[var(--text-tertiary)]">{t("demo.model")}</div>
                    <div className="text-lg font-semibold text-[var(--text-primary)] mt-0.5">{t("demo.modelName")}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-2xl font-semibold text-[var(--text-primary)]">×300</div>
                    <div className="text-xs text-[var(--text-tertiary)]">{t("demo.days", { days: 5 })}</div>
                  </div>
                </div>

                <div className="mt-6 flex flex-col gap-3">
                  {demo.map((d, i) => (
                    <div key={d.city} className="rounded-xl border border-[var(--border)] p-3">
                      <div className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2 text-[var(--text-primary)]">
                          <span className="w-6 h-6 rounded-md bg-[var(--bg-secondary)] flex items-center justify-center"><Printer size={13} className="text-[#FF6B35]" /></span>
                          {t("demo.printer", { n: i + 1 })} · <span className="text-[var(--text-tertiary)]">{d.city}</span>
                        </span>
                        <span className="font-mono text-xs text-[var(--text-secondary)]">{d.qty} · {t("demo.plates", { count: d.plates })}</span>
                      </div>
                      <div className="mt-2.5 h-1.5 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
                        <div className="h-full rounded-full bg-gradient-to-r from-[#FF6B35] to-[#ff9a6b]" style={{ width: `${d.pct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                  {[
                    { k: t("demo.parcels"), v: "3" },
                    { k: t("demo.production"), v: t("demo.productionValue") },
                    { k: t("demo.delivery"), v: t("demo.deliveryValue") },
                  ].map((c) => (
                    <div key={c.k} className="rounded-lg bg-[var(--bg-secondary)] py-2.5">
                      <div className="text-sm font-semibold text-[var(--text-primary)]">{c.v}</div>
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)] mt-0.5">{c.k}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-[var(--text-tertiary)] text-center">{t("demo.note")}</p>
          </div>
        </div>
      </section>

      {/* ── NASIL ÇALIŞIR ────────────────────────────────────── */}
      <section className="py-20 sm:py-28 border-b border-[var(--border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl">
            <Eyebrow>{t("steps.eyebrow")}</Eyebrow>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">{t("steps.title")}</h2>
            <p className="mt-4 text-[var(--text-secondary)] leading-relaxed">{t("steps.subtitle")}</p>
          </div>
          <ol className="mt-14 grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--border)] rounded-2xl overflow-hidden border border-[var(--border)]">
            {steps.map((s, i) => {
              const Icon = s.icon;
              return (
                <li key={s.title} className="bg-[var(--bg-primary)] p-6 sm:p-7 flex flex-col">
                  <div className="flex items-center justify-between">
                    <span className="w-10 h-10 rounded-xl bg-[rgba(255,107,53,0.1)] text-[#FF6B35] flex items-center justify-center"><Icon size={18} /></span>
                    <span className="font-mono text-xs text-[var(--text-tertiary)]">0{i + 1}</span>
                  </div>
                  <h3 className="mt-6 font-medium text-[var(--text-primary)]">{s.title}</h3>
                  <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">{s.desc}</p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* ── PLANLAMA: 30 ADET / 3 GÜN ÖRNEĞİ ─────────────────── */}
      <section className="py-20 sm:py-28 border-b border-[var(--border)] bg-[var(--bg-secondary)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
          <div>
            <Eyebrow>{t("plan.eyebrow")}</Eyebrow>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">{t("plan.title")}</h2>
            <p className="mt-4 text-[var(--text-secondary)] leading-relaxed">{t("plan.subtitle")}</p>
            <ul className="mt-8 flex flex-col gap-4">
              {(["p1", "p2", "p3"] as const).map((k) => (
                <li key={k} className="flex gap-3">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#FF6B35] shrink-0" />
                  <span className="text-sm text-[var(--text-secondary)] leading-relaxed">{t(`plan.${k}`)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-primary)] p-6 sm:p-8">
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--text-tertiary)]">{t("plan.exampleLabel")}</span>
              <span className="text-sm font-medium text-[var(--text-primary)]">{t("plan.example")}</span>
            </div>
            <div className="mt-8 grid grid-cols-3 gap-2">
              {[1, 2, 3].map((d) => (
                <div key={d} className="text-center font-mono text-[11px] text-[var(--text-tertiary)]">{t("plan.day", { d })}</div>
              ))}
              <div className="col-span-1 h-11 rounded-lg bg-[#FF6B35] text-white text-xs font-medium flex items-center justify-center gap-1.5">
                <Printer size={13} /> {t("plan.production")}
              </div>
              <div className="col-span-2 h-11 rounded-lg border border-dashed border-[#10B981]/60 bg-[rgba(16,185,129,0.08)] text-[#10B981] text-xs font-medium flex items-center justify-center gap-1.5">
                <Truck size={13} /> {t("plan.shipping")}
              </div>
            </div>
            <div className="mt-8 grid grid-cols-2 gap-3">
              {[
                { k: t("plan.platesLabel"), v: t("plan.platesValue") },
                { k: t("plan.printersLabel"), v: t("plan.printersValue") },
              ].map((c) => (
                <div key={c.k} className="rounded-xl bg-[var(--bg-secondary)] p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">{c.k}</div>
                  <div className="mt-1 text-sm font-medium text-[var(--text-primary)]">{c.v}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── ŞEFFAF FİYAT ─────────────────────────────────────── */}
      <section className="py-20 sm:py-28 border-b border-[var(--border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl">
            <Eyebrow>{t("pricing.eyebrow")}</Eyebrow>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">{t("pricing.title")}</h2>
            <p className="mt-4 text-[var(--text-secondary)] leading-relaxed">{t("pricing.subtitle")}</p>
          </div>
          <div className="mt-12 grid md:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-[var(--border)] p-6 sm:p-8">
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]"><Boxes size={16} className="text-[#10B981]" /> {t("pricing.volumeTitle")}</div>
              <table className="mt-6 w-full text-sm">
                <tbody>
                  <tr className="border-b border-[var(--border)]">
                    <td className="py-3 text-[var(--text-secondary)]">{t("pricing.qtyRange", { from: 1, to: discountRows[0].minQty - 1 })}</td>
                    <td className="py-3 text-right font-mono text-[var(--text-tertiary)]">—</td>
                  </tr>
                  {discountRows.map((r, i) => (
                    <tr key={r.minQty} className={i < discountRows.length - 1 ? "border-b border-[var(--border)]" : ""}>
                      <td className="py-3 text-[var(--text-secondary)]">
                        {i < discountRows.length - 1
                          ? t("pricing.qtyRange", { from: r.minQty, to: discountRows[i + 1].minQty - 1 })
                          : t("pricing.qtyFrom", { from: r.minQty })}
                      </td>
                      <td className="py-3 text-right font-mono font-medium text-[#10B981]">−%{pct(r.rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-4 text-xs text-[var(--text-tertiary)]">{t("pricing.volumeNote")}</p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] p-6 sm:p-8">
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]"><CalendarClock size={16} className="text-[#FF6B35]" /> {t("pricing.rushTitle")}</div>
              <table className="mt-6 w-full text-sm">
                <tbody>
                  {rushRows.map((r, i) => (
                    <tr key={r.maxDays} className="border-b border-[var(--border)]">
                      <td className="py-3 text-[var(--text-secondary)]">
                        {i === 0 ? t("pricing.days", { days: r.maxDays }) : t("pricing.dayRange", { from: rushRows[i - 1].maxDays + 1, to: r.maxDays })}
                      </td>
                      <td className="py-3 text-right font-mono font-medium text-[#FF6B35]">+%{pct(r.rate)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="py-3 text-[var(--text-secondary)]">{t("pricing.daysFrom", { days: rushRows[rushRows.length - 1].maxDays + 1 })}</td>
                    <td className="py-3 text-right font-mono text-[var(--text-tertiary)]">—</td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-4 text-xs text-[var(--text-tertiary)]">{t("pricing.rushNote")}</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── GÜVENCE ──────────────────────────────────────────── */}
      <section className="py-20 sm:py-28 border-b border-[var(--border)] bg-[var(--bg-secondary)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl">
            <Eyebrow>{t("trust.eyebrow")}</Eyebrow>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">{t("trust.title")}</h2>
          </div>
          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {guarantees.map((g) => {
              const Icon = g.icon;
              return (
                <div key={g.title} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-primary)] p-6">
                  <Icon size={20} className="text-[#FF6B35]" />
                  <h3 className="mt-5 font-medium text-[var(--text-primary)]">{g.title}</h3>
                  <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">{g.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── BİREYSEL: KATALOG ────────────────────────────────── */}
      <div className="pt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-12">
          <Eyebrow>{t("single.eyebrow")}</Eyebrow>
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">{t("single.title")}</h2>
          <p className="mt-4 text-[var(--text-secondary)] leading-relaxed max-w-2xl">{t("single.subtitle")}</p>
        </div>
        <ModelGrid />
      </div>

      {/* ── İKİ TARAF: TASARIMCI / YAZICI ────────────────────── */}
      <section className="py-20 sm:py-28 border-b border-[var(--border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid md:grid-cols-2 gap-5">
          {[
            { icon: Printer,  title: t("sides.printerTitle"),  desc: t("sides.printerDesc"),  cta: t("sides.printerCta"),  href: L("/become-partner"), accent: "#10B981" },
            { icon: PenTool,  title: t("sides.designerTitle"), desc: t("sides.designerDesc"), cta: t("sides.designerCta"), href: L("/upload"),         accent: "#FF6B35" },
          ].map((c) => {
            const Icon = c.icon;
            return (
              <Link key={c.title} href={c.href}
                className="group rounded-2xl border border-[var(--border)] p-7 sm:p-9 hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)] transition-colors">
                <Icon size={22} style={{ color: c.accent }} />
                <h3 className="mt-6 text-xl font-semibold tracking-tight text-[var(--text-primary)]">{c.title}</h3>
                <p className="mt-3 text-sm text-[var(--text-secondary)] leading-relaxed max-w-md">{c.desc}</p>
                <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium" style={{ color: c.accent }}>
                  {c.cta} <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ── SON ÇAĞRI ────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[#0B1120]" />
        <div className="absolute -bottom-40 left-1/2 -translate-x-1/2 w-[800px] h-[400px] rounded-full bg-[#FF6B35] opacity-25 blur-[120px]" />
        <div className="relative max-w-4xl mx-auto px-4 sm:px-6 py-24 text-center">
          <h2 className="text-3xl sm:text-5xl font-semibold tracking-[-0.03em] text-white">{t("cta.title")}</h2>
          <p className="mt-5 text-slate-300 leading-relaxed max-w-xl mx-auto">{t("cta.subtitle")}</p>
          <div className="mt-9 flex flex-col sm:flex-row gap-3 justify-center">
            <Link href={L("/upload")} className="inline-flex items-center justify-center gap-2 h-12 px-7 rounded-xl bg-[#FF6B35] text-white text-sm font-medium hover:bg-[#e85e2a] transition-colors">
              <Upload size={16} /> {t("hero.ctaPrimary")}
            </Link>
            <Link href={L("/catalog")} className="inline-flex items-center justify-center h-12 px-7 rounded-xl border border-white/20 text-white text-sm hover:bg-white/5 transition-colors">
              {t("hero.ctaSecondary")}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { FeaturedViewer } from "@/components/home/FeaturedViewer";
import { RolesSection } from "@/components/home/RolesSection";
import { ValuesSection } from "@/components/home/ValuesSection";
import { ManifestoSection } from "@/components/home/ManifestoSection";
import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import { Upload, Settings, CreditCard, Package } from "lucide-react";

export const metadata = {
  title: "How It Works | ShapeBazaar",
};

export default async function HowItWorksPage() {
  const t = await getTranslations("howItWorks");
  const locale = await getLocale();

  const steps = [
    { icon: Upload,     title: t("step1Title"), desc: t("step1Desc") },
    { icon: Settings,   title: t("step2Title"), desc: t("step2Desc") },
    { icon: CreditCard, title: t("step3Title"), desc: t("step3Desc") },
    { icon: Package,    title: t("step4Title"), desc: t("step4Desc") },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        {/* Başlık */}
        <section className="border-b border-[var(--border)]">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-20 pb-14 text-center">
            <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#FF6B35] mb-4">ShapeBazaar</div>
            <h1 className="text-4xl sm:text-5xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">{t("pageTitle")}</h1>
            <p className="mt-5 text-lg text-[var(--text-secondary)] leading-relaxed">{t("pageSubtitle")}</p>
          </div>
        </section>

        {/* Adımlar */}
        <section className="py-16 sm:py-20 border-b border-[var(--border)]">
          <ol className="max-w-6xl mx-auto px-4 sm:px-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--border)] rounded-2xl overflow-hidden border border-[var(--border)]">
            {steps.map((step, i) => {
              const Icon = step.icon;
              return (
                <li key={step.title} className="bg-[var(--bg-primary)] p-7 flex flex-col">
                  <div className="flex items-center justify-between">
                    <span className="w-10 h-10 rounded-xl bg-[rgba(255,107,53,0.1)] text-[#FF6B35] flex items-center justify-center"><Icon size={18} /></span>
                    <span className="font-mono text-xs text-[var(--text-tertiary)]">0{i + 1}</span>
                  </div>
                  <h3 className="mt-6 font-medium text-[var(--text-primary)]">{step.title}</h3>
                  <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">{step.desc}</p>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Etkileşimli örnek: model seç — yapılandır — sipariş ver */}
        <FeaturedViewer />
        <RolesSection />
        <ValuesSection />
        <ManifestoSection />

        {/* Çağrı */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-[#0B1120]" />
          <div className="absolute -bottom-40 left-1/2 -translate-x-1/2 w-[800px] h-[400px] rounded-full bg-[#FF6B35] opacity-25 blur-[120px]" />
          <div className="relative max-w-4xl mx-auto px-4 sm:px-6 py-20 text-center">
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-white">{t("ctaTitle")}</h2>
            <p className="mt-4 text-slate-300">{t("ctaSubtitle")}</p>
            <div className="mt-8 flex gap-3 justify-center flex-wrap">
              <Link href={`/${locale}/upload`} className="inline-flex items-center h-12 px-7 rounded-xl bg-[#FF6B35] text-white text-sm font-medium hover:bg-[#e85e2a] transition-colors">
                {t("uploadCta")}
              </Link>
              <Link href={`/${locale}/catalog`} className="inline-flex items-center h-12 px-7 rounded-xl border border-white/20 text-white text-sm hover:bg-white/5 transition-colors">
                {t("exploreCta")}
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

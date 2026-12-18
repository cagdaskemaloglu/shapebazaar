import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { DISTANCE_SALES_VERSION, companyLegalValues } from "@shapebazaar/shared";

const PRE_INFO = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"] as const;
const CONTRACT = ["s1", "s2", "s3", "s4", "s5", "s6", "s7"] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "distanceSales" });
  return { title: `${t("metaTitle")} | ShapeBazaar` };
}

/**
 * Ön Bilgilendirme Formu + Mesafeli Satış Sözleşmesi. Sepetteki onay kutusu buraya bağlanır; onaylanan sürüm
 * (`DISTANCE_SALES_VERSION`) siparişe yazılır. Metin değişirse sürümü de değiştir (packages/shared/src/legal.ts).
 */
export default async function DistanceSalesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "distanceSales" });

  // Satıcı bilgileri tek kaynaktan (packages/shared/src/company.ts); eksik alan yer tutucu olarak görünür
  const company = companyLegalValues(locale);
  const section = (group: "preInfo" | "contract", key: string) => (
    <section key={key} className="mb-8">
      <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">{t(`${group}.${key}.title`)}</h3>
      {t(`${group}.${key}.body`, company).split("\n").map((line, i) => (
        <p key={i} className="text-slate-600 dark:text-slate-300 leading-relaxed">{line}</p>
      ))}
    </section>
  );

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-12">
        <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white mb-2">{t("title")}</h1>
        <p className="text-sm text-slate-500 mb-6">{t("version", { version: DISTANCE_SALES_VERSION })}</p>
        <p className="text-slate-600 dark:text-slate-300 leading-relaxed mb-10">{t("intro")}</p>

        <h2 id="pre-information" className="text-2xl font-bold text-slate-900 dark:text-white mb-6">{t("preInfoTitle")}</h2>
        {PRE_INFO.map((k) => section("preInfo", k))}

        <h2 id="agreement" className="text-2xl font-bold text-slate-900 dark:text-white mt-12 mb-6">{t("contractTitle")}</h2>
        {CONTRACT.map((k) => section("contract", k))}

        <p className="mt-10 text-sm">
          <Link href={`/${locale}/privacy`} className="text-[#FF6B35] hover:underline">{t("privacyLink")}</Link>
        </p>
      </main>
      <Footer />
    </div>
  );
}

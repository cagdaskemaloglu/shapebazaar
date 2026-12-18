import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { getTranslations } from "next-intl/server";

const ITEMS = ["weapons", "explosives", "drugs", "security", "counterfeit", "medical", "food", "hate", "ip"] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "prohibited" });
  return { title: `${t("title")} | ShapeBazaar` };
}

/** Yasaklı ürünler: yükleme beyanı ve admin onay kontrol listesi buraya bağlanır; şikâyet nedeni "prohibited". */
export default async function ProhibitedPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "prohibited" });
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-12">
        <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white mb-4">{t("title")}</h1>
        <p className="text-slate-600 dark:text-slate-300 leading-relaxed mb-8">{t("intro")}</p>
        <ul className="flex flex-col gap-4 mb-8">
          {ITEMS.map((k) => (
            <li key={k} className="border-l-2 border-[#FF6B35] pl-4">
              <div className="font-semibold text-slate-900 dark:text-white">{t(`items.${k}.title`)}</div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{t(`items.${k}.body`)}</p>
            </li>
          ))}
        </ul>
        <p className="text-slate-600 dark:text-slate-300 leading-relaxed mb-4">{t("outro")}</p>
        <Link href={`/${locale}/report`} className="text-[#FF6B35] font-medium hover:underline">{t("reportLink")}</Link>
      </main>
      <Footer />
    </div>
  );
}

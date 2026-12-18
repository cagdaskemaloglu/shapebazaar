import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { getTranslations } from "next-intl/server";
import { ReportForm } from "@/components/report/ReportForm";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "report" });
  return { title: `${t("title")} | ShapeBazaar`, robots: { index: false } };
}

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ model?: string }> }) {
  const { model } = await searchParams;
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-12">
        <ReportForm initialModelId={typeof model === "string" ? model : ""} />
      </main>
      <Footer />
    </div>
  );
}

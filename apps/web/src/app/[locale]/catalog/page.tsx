import type { Metadata } from "next";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { ModelsPageClient } from "@/components/models/ModelsPageClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isTR = locale === "tr";
  return {
    title: isTR ? "ShapeBazaar — 3D Modeller" : "ShapeBazaar — 3D Models",
    description: isTR
      ? "Lisanslı 3D baskı modellerini keşfedin; kategoriye, fiyata ve puana göre filtreleyin, yerel yazıcılara bastırın."
      : "Browse licensed 3D print models; filter by category, price and rating, and have them printed locally.",
    openGraph: {
      title: isTR ? "ShapeBazaar — 3D Modeller" : "ShapeBazaar — 3D Models",
      description: isTR
        ? "Lisanslı 3D baskı modellerini keşfedin, yerel yazıcılara bastırın."
        : "Browse licensed 3D print models and have them printed locally.",
      url: `https://www.shapebazaar.com/${locale}/catalog`,
      siteName: "ShapeBazaar",
      images: [{ url: "https://www.shapebazaar.com/logo.png", width: 800, height: 600 }],
    },
    alternates: {
      canonical: `https://www.shapebazaar.com/${locale}/catalog`,
      languages: {
        "tr": "https://www.shapebazaar.com/tr/catalog",
        "en": "https://www.shapebazaar.com/en/catalog",
      },
    },
  };
}

export default function CatalogPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        <ModelsPageClient />
      </main>
      <Footer />
    </div>
  );
}

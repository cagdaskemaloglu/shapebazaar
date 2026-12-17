import type { Metadata } from "next";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { LandingPage } from "@/components/landing/LandingPage";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isTR = locale === "tr";
  return {
    title: isTR ? "ShapeBazaar — Toplu 3D Baskı, Söz Verilen Günde Teslim" : "ShapeBazaar — Bulk 3D Printing, Delivered on Time",
    description: isTR
      ? "Modelini yükle, adedi ve teslim süresini gir. Yerel yazıcı ağı siparişini kapasiteye göre bölüp basar ve söz verilen günde teslim eder."
      : "Upload your model, set quantity and delivery time. A network of local printers splits, prints and delivers your order on the promised day.",
    openGraph: {
      title: isTR ? "ShapeBazaar — Toplu 3D Baskı" : "ShapeBazaar — Bulk 3D Printing",
      description: isTR
        ? "Toplu 3D baskı siparişin, söz verilen günde kapında."
        : "Your bulk 3D print order, at your door on the promised day.",
      url: `https://www.shapebazaar.com/${locale}`,
      siteName: "ShapeBazaar",
      images: [{ url: "https://www.shapebazaar.com/logo.png", width: 800, height: 600 }],
    },
    alternates: {
      canonical: `https://www.shapebazaar.com/${locale}`,
      languages: {
        "tr": "https://www.shapebazaar.com/tr",
        "en": "https://www.shapebazaar.com/en",
      },
    },
  };
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        <LandingPage locale={locale} />
      </main>
      <Footer />
    </div>
  );
}

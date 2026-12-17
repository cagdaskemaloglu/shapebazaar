import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getMessages } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { CartDrawerProvider } from "@/components/cart/CartDrawerContext";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "../globals.css";

export const metadata: Metadata = {
  title: {
    default: "ShapeBazaar — Licensed 3D models, printed locally",
    template: "%s | ShapeBazaar",
  },
  description: "Find licensed 3D models from around the world and have them printed by local printers — single pieces or bulk orders, delivered on the promised day.",
  keywords: ["3D printing service", "bulk 3D printing", "licensed 3D models", "ShapeBazaar", "3D baskı", "toplu 3D baskı", "3D model"],
  authors: [{ name: "ShapeBazaar", url: "https://www.shapebazaar.com" }],
  creator: "ShapeBazaar",
  metadataBase: new URL("https://www.shapebazaar.com"),
  openGraph: {
    type: "website",
    siteName: "ShapeBazaar",
    title: "ShapeBazaar — Licensed 3D models, printed locally",
    description: "Licensed 3D models from around the world, printed by local printers and delivered on the promised day.",
    images: [{ url: "/logo.png", width: 800, height: 600, alt: "ShapeBazaar" }],
  },
  twitter: {
    card: "summary_large_image",
    site: "@shapebazaar",
    creator: "@shapebazaar",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const messages = await getMessages();

  return (
    <html lang={locale} suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="antialiased">
        <NextIntlClientProvider messages={messages}>
          <ThemeProvider>
            <CartDrawerProvider>
              {children}
              <CartDrawer />
            </CartDrawerProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
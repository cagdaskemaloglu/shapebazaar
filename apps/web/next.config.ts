import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Güvenlik başlıkları (docs/SECURITY.md). Ödeme PayTR'ye tam sayfa yönlendirmeyle gider (iframe yok).
// İçerik güvenlik politikası — Aralık 2026'da Report-Only'den uygulamaya alındı: canlıda halka açık 25 sayfa +
// 3D görüntüleyicili model sayfası Playwright ile tarandı, ihlal yok (docs/SECURITY.md).
// connect-src'deki `blob:`: yükleme önizlemesi yerel dosyayı blob adresinden three.js loader'ıyla fetch eder;
// olmazsa giriş gerektiren yükleme/panel önizlemesi kırılır (taramada görünmez, tarayıcıda ayrıca doğrulandı).
const CSP = [
  "default-src 'self'",
  // Next.js satır içi başlatma betikleri nonce'suz; vercel.live yalnız önizleme araç çubuğu
  "script-src 'self' 'unsafe-inline' https://vercel.live",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co https://lh3.googleusercontent.com",
  "font-src 'self' data:",
  "connect-src 'self' blob: data: https://*.supabase.co wss://*.supabase.co https://vercel.live",
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "frame-src 'self' https://vercel.live",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  // packages/shared derlenmemiş (raw) TypeScript olarak paylaşılıyor —
  // Next.js'in bunu kendi build pipeline'ında transpile etmesi gerekiyor.
  transpilePackages: ["@shapebazaar/shared"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options",    value: "nosniff" },
          { key: "X-Frame-Options",           value: "DENY"    },
          { key: "Referrer-Policy",           value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "Permissions-Policy",        value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          { key: "Content-Security-Policy",   value: CSP },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);

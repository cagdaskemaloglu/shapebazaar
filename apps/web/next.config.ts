import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Güvenlik başlıkları (docs/SECURITY.md). Ödeme PayTR'ye tam sayfa yönlendirmeyle gider (iframe yok).
const CSP_ENFORCED = [
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");

const CSP_REPORT_ONLY = [
  "default-src 'self'",
  // Next.js satır içi başlatma betikleri nonce'suz; vercel.live yalnız önizleme araç çubuğu
  "script-src 'self' 'unsafe-inline' https://vercel.live",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co https://lh3.googleusercontent.com",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://vercel.live",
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
          // Düşük riskli yönergeler hemen uygulanır (çerçeveleme, <base>, eklenti, form hedefi)
          { key: "Content-Security-Policy",   value: CSP_ENFORCED },
          // Kaynak yönergeleri önce yalnız raporlanır: tarayıcı konsolunda ihlal yoksa CSP_ENFORCED'a taşınır
          { key: "Content-Security-Policy-Report-Only", value: CSP_REPORT_ONLY },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);

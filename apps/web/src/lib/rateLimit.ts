import type { NextRequest } from "next/server";

/**
 * Basit, süreç içi (in-memory) oran sınırı. Sunucusuz ortamda her örneğin kendi sayacı vardır →
 * kesin değil, "en iyi çaba" korumasıdır (kaba kötüye kullanımı keser). Kalıcı ve dağıtık sınır
 * (Upstash/Vercel WAF) `docs/STARTUP-PLANI.md` Faz B'de.
 */
const buckets = new Map<string, number[]>();

export function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || req.headers.get("x-real-ip") || "unknown").trim();
}

/** `limit` istek / `windowMs` aşılırsa false döner. */
export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const since = now - windowMs;
  const hits = (buckets.get(key) ?? []).filter((t) => t > since);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (!v.some((t) => t > since)) buckets.delete(k);
  }
  return true;
}

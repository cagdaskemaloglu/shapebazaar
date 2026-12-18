import type { NextRequest } from "next/server";

/**
 * Vercel Cron isteği mi? `Authorization: Bearer <CRON_SECRET>`.
 * CRON_SECRET tanımlı değilse HER ZAMAN false: aksi hâlde "Bearer undefined" başlığı kabul edilirdi.
 */
export function isCronRequest(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  return !!secret && req.headers.get("authorization") === `Bearer ${secret}`;
}

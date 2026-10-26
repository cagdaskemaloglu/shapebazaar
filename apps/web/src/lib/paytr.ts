import crypto from "node:crypto";

/**
 * PayTR iFrame API entegrasyonu (https://dev.paytr.com/iframe-api).
 *
 * Akış:
 *  1) Sunucu `get-token` ile ödeme oturumu açar (merchant_oid = sipariş UUID'si, tireler OLMADAN).
 *  2) İstemci (web: tam sayfa yönlendirme, mobil: WebView) `PAYTR_PAYMENT_URL + token` adresini açar.
 *  3) Ödeme sonrası PayTR kullanıcıyı `merchant_ok_url` / `merchant_fail_url`'e yönlendirir. Bu adreslere
 *     VERİ GELMEZ ve sonuç için güvenilmez — ödemenin KESİN sonucu Bildirim URL'ine (callback) PayTR
 *     sunucusundan gelen asenkron POST'tur. Bildirim hash ile doğrulanır ve düz metin `OK` ile yanıtlanır.
 *  4) Bildirimler tekrarlanabilir → işlemler idempotent olmalı.
 */

const GET_TOKEN_URL = "https://www.paytr.com/odeme/api/get-token";
const REFUND_URL    = "https://www.paytr.com/odeme/iade";
export const PAYTR_PAYMENT_URL = "https://www.paytr.com/odeme/guvenli/";

export interface PaytrConfig {
  merchantId: string;
  merchantKey: string;
  merchantSalt: string;
  /** "1" = test, "0" = canlı. Açıkça verilmezse yapılandırma geçersiz sayılır (yanlışlıkla test/canlı karışmasın). */
  testMode: "0" | "1";
}

export function getPaytrConfig(env: Record<string, string | undefined> = process.env): PaytrConfig | null {
  const { PAYTR_MERCHANT_ID: merchantId, PAYTR_MERCHANT_KEY: merchantKey, PAYTR_MERCHANT_SALT: merchantSalt, PAYTR_TEST_MODE: testMode } = env;
  if (!merchantId || !merchantKey || !merchantSalt || (testMode !== "0" && testMode !== "1")) return null;
  return { merchantId, merchantKey, merchantSalt, testMode };
}

/** HMAC-SHA256 → base64 (PayTR'ın tüm imzaları) */
export const hmacBase64 = (data: string, key: string) =>
  crypto.createHmac("sha256", key).update(data).digest("base64");

// ── Sipariş ↔ merchant_oid ───────────────────────────────────────────────
// merchant_oid yalnızca alfanümerik olabilir (en fazla 64 karakter): UUID'nin tireleri atılır.
export const orderIdToOid = (orderId: string) => orderId.replace(/-/g, "");

export function oidToOrderId(oid: string): string | null {
  if (!/^[0-9a-f]{32}$/i.test(oid)) return null;
  const o = oid.toLowerCase();
  return `${o.slice(0, 8)}-${o.slice(8, 12)}-${o.slice(12, 16)}-${o.slice(16, 20)}-${o.slice(20)}`;
}

// ── İmzalar ──────────────────────────────────────────────────────────────
export function computeTokenHash(cfg: PaytrConfig, p: {
  userIp: string; merchantOid: string; email: string; paymentAmount: string;
  userBasket: string; noInstallment: string; maxInstallment: string; currency: string;
}): string {
  const hashStr = cfg.merchantId + p.userIp + p.merchantOid + p.email + p.paymentAmount + p.userBasket +
                  p.noInstallment + p.maxInstallment + p.currency + cfg.testMode;
  return hmacBase64(hashStr + cfg.merchantSalt, cfg.merchantKey);
}

export const computeCallbackHash = (cfg: PaytrConfig, n: { merchant_oid: string; status: string; total_amount: string }) =>
  hmacBase64(n.merchant_oid + cfg.merchantSalt + n.status + n.total_amount, cfg.merchantKey);

export const computeRefundHash = (cfg: PaytrConfig, p: { merchantOid: string; returnAmount: string }) =>
  hmacBase64(cfg.merchantId + p.merchantOid + p.returnAmount + cfg.merchantSalt, cfg.merchantKey);

/** Bildirimin PayTR'dan geldiğini doğrular (sabit zamanlı karşılaştırma). */
export function verifyCallback(cfg: PaytrConfig, n: { merchant_oid: string; status: string; total_amount: string; hash: string }): boolean {
  const expected = Buffer.from(computeCallbackHash(cfg, n));
  const given = Buffer.from(n.hash ?? "");
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// ── Yardımcılar ──────────────────────────────────────────────────────────
const TR_MAP: Record<string, string> = { ç: "c", Ç: "C", ğ: "g", Ğ: "G", ı: "i", İ: "I", ö: "o", Ö: "O", ş: "s", Ş: "S", ü: "u", Ü: "U" };
/** PayTR e-postada Türkçe karakter kabul etmez (en fazla 100 karakter). */
export const sanitizeEmail = (email: string) => email.replace(/[çÇğĞıİöÖşŞüÜ]/g, (c) => TR_MAP[c]).slice(0, 100);
export const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

/** Müşterinin gerçek IP'si (PayTR ister; en fazla 39 karakter). Vercel/proxy arkasında x-forwarded-for. */
export function clientIp(headers: { get(name: string): string | null }): string {
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return truncate(fwd || headers.get("x-real-ip") || "127.0.0.1", 39);
}

// ── Token alma ───────────────────────────────────────────────────────────
export interface PaytrTokenInput {
  userIp: string;
  merchantOid: string;
  email: string;
  amountKurus: number;                     // 100.99 TL → 10099
  basket: [name: string, price: string, qty: number][];
  userName: string;
  userAddress: string;
  userPhone: string;
  okUrl: string;
  failUrl: string;
  lang: "tr" | "en";
}

export async function createPaytrToken(cfg: PaytrConfig, input: PaytrTokenInput): Promise<string> {
  if (!Number.isInteger(input.amountKurus) || input.amountKurus <= 0) throw new Error("PAYTR_INVALID_AMOUNT");

  const userBasket = Buffer.from(JSON.stringify(input.basket)).toString("base64");
  const email = sanitizeEmail(input.email);
  const paymentAmount = String(input.amountKurus);
  const noInstallment = "1";     // tek çekim (taksit/vade farkı yok → tahsil edilen tutar sipariş tutarına eşit)
  const maxInstallment = "0";
  const currency = "TL";

  const paytrToken = computeTokenHash(cfg, {
    userIp: input.userIp, merchantOid: input.merchantOid, email, paymentAmount, userBasket,
    noInstallment, maxInstallment, currency,
  });

  const body = new URLSearchParams({
    merchant_id: cfg.merchantId,
    user_ip: input.userIp,
    merchant_oid: input.merchantOid,
    email,
    payment_amount: paymentAmount,
    paytr_token: paytrToken,
    user_basket: userBasket,
    debug_on: cfg.testMode === "1" ? "1" : "0",
    no_installment: noInstallment,
    max_installment: maxInstallment,
    user_name: truncate(input.userName, 60),
    user_address: truncate(input.userAddress, 400),
    user_phone: truncate(input.userPhone, 20),
    merchant_ok_url: truncate(input.okUrl, 400),
    merchant_fail_url: truncate(input.failUrl, 400),
    timeout_limit: "30",
    currency,
    test_mode: cfg.testMode,
    lang: input.lang,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(GET_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => null)) as { status?: string; token?: string; reason?: string } | null;
    if (json?.status === "success" && json.token) return json.token;
    throw new Error(`PAYTR_TOKEN_FAILED: ${json?.reason ?? res.status}`);
  } finally {
    clearTimeout(timer);
  }
}

// ── İade ─────────────────────────────────────────────────────────────────
export type PaytrRefundResult = { ok: true } | { ok: false; errNo?: string; message: string };

/** Tamamlanmış bir ödemenin tamamını/bir kısmını iade eder (https://dev.paytr.com/iade-api). */
export async function refundPaytr(cfg: PaytrConfig, p: { merchantOid: string; amountTL: number; referenceNo?: string }): Promise<PaytrRefundResult> {
  const returnAmount = p.amountTL.toFixed(2);
  const body = new URLSearchParams({
    merchant_id: cfg.merchantId,
    merchant_oid: p.merchantOid,
    return_amount: returnAmount,
    paytr_token: computeRefundHash(cfg, { merchantOid: p.merchantOid, returnAmount }),
  });
  if (p.referenceNo) body.set("reference_no", p.referenceNo);

  try {
    const res = await fetch(REFUND_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(20000),
    });
    const json = (await res.json().catch(() => null)) as { status?: string; err_no?: string; err_msg?: string } | null;
    if (json?.status === "success") return { ok: true };
    return { ok: false, errNo: json?.err_no, message: json?.err_msg ?? `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "network_error" };
  }
}

// ── Bildirim (callback) karar mantığı — saf fonksiyon, birim testlenebilir ──
export interface CallbackNotification { merchant_oid: string; status: string; total_amount: string }
export interface OrderForCallback { status: string; total_amount: number | string }

export type CallbackAction =
  | { kind: "IGNORE"; reason: string }
  | { kind: "MARK_PAID" }
  | { kind: "MARK_FAILED" }
  /** Para PayTR'da tahsil edildi ama siparişi "ödendi" yapamayız (tutar uyuşmuyor / sipariş iptal edilmiş) → iade bekliyor */
  | { kind: "FLAG_REFUND"; reason: "amount_mismatch" | "paid_after_cancel"; cancelOrder: boolean };

export function decideCallbackAction(order: OrderForCallback | null, n: CallbackNotification): CallbackAction {
  if (!order) return { kind: "IGNORE", reason: "order_not_found" };

  if (n.status === "success") {
    switch (order.status) {
      case "pending": {
        const paidKurus = Number(n.total_amount);
        const expectedKurus = Math.round(Number(order.total_amount) * 100);
        // total_amount ≥ sipariş tutarı olmalı (taksitte vade farkıyla büyük gelebilir). Eksikse sipariş ödenmiş sayılmaz.
        if (!Number.isFinite(paidKurus) || paidKurus < expectedKurus) {
          return { kind: "FLAG_REFUND", reason: "amount_mismatch", cancelOrder: true };
        }
        return { kind: "MARK_PAID" };
      }
      case "cancelled":
        return { kind: "FLAG_REFUND", reason: "paid_after_cancel", cancelOrder: false };
      default:
        return { kind: "IGNORE", reason: "already_processed" }; // paid/in_print/…/refunded: tekrarlanan bildirim
    }
  }
  if (n.status === "failed") {
    return order.status === "pending" ? { kind: "MARK_FAILED" } : { kind: "IGNORE", reason: "not_pending" };
  }
  return { kind: "IGNORE", reason: "unknown_status" };
}

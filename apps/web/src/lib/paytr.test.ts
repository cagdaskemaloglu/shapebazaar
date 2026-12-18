import { describe, it, expect } from "vitest";
import crypto from "crypto";
import {
  getPaytrConfig, orderIdToOid, oidToOrderId, computeCallbackHash, computeRefundHash, computeTokenHash,
  verifyCallback, decideCallbackAction, sanitizeEmail,
} from "./paytr";

const cfg = { merchantId: "123456", merchantKey: "KEY", merchantSalt: "SALT", testMode: "1" as const };
const b64 = (s: string) => crypto.createHmac("sha256", "KEY").update(s).digest("base64");

describe("getPaytrConfig", () => {
  it("test modu açıkça verilmezse geçersiz", () => {
    expect(getPaytrConfig({ PAYTR_MERCHANT_ID: "1", PAYTR_MERCHANT_KEY: "k", PAYTR_MERCHANT_SALT: "s" })).toBeNull();
    expect(getPaytrConfig({ PAYTR_MERCHANT_ID: "1", PAYTR_MERCHANT_KEY: "k", PAYTR_MERCHANT_SALT: "s", PAYTR_TEST_MODE: "yes" })).toBeNull();
    expect(getPaytrConfig({ PAYTR_MERCHANT_ID: "1", PAYTR_MERCHANT_KEY: "k", PAYTR_MERCHANT_SALT: "s", PAYTR_TEST_MODE: "0" })?.testMode).toBe("0");
  });
});

describe("merchant_oid", () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  it("UUID ↔ tiresiz oid gidiş-dönüş", () => {
    expect(orderIdToOid(id)).toBe("0f8fad5bd9cb469fa16570867728950e");
    expect(oidToOrderId(orderIdToOid(id))).toBe(id);
  });
  it("geçersiz oid → null", () => {
    expect(oidToOrderId("abc")).toBeNull();
    expect(oidToOrderId("0f8fad5bd9cb469fa16570867728950e00")).toBeNull();
    expect(oidToOrderId("zz8fad5bd9cb469fa16570867728950e")).toBeNull();
  });
});

describe("imzalar (PayTR dokümanındaki sırayla)", () => {
  it("bildirim: oid + salt + status + total_amount", () => {
    expect(computeCallbackHash(cfg, { merchant_oid: "OID", status: "success", total_amount: "1000" })).toBe(b64("OIDSALTsuccess1000"));
  });
  it("iade: merchant_id + oid + tutar + salt", () => {
    expect(computeRefundHash(cfg, { merchantOid: "OID", returnAmount: "10.00" })).toBe(b64("123456OID10.00SALT"));
  });
  it("token: alanlar + test_mode + salt", () => {
    const h = computeTokenHash(cfg, {
      userIp: "1.2.3.4", merchantOid: "OID", email: "a@b.c", paymentAmount: "1000", userBasket: "W10=",
      noInstallment: "0", maxInstallment: "0", currency: "TL",
    });
    expect(h).toBe(b64("1234561.2.3.4OIDa@b.c1000W10=00TL1SALT"));
  });
});

describe("verifyCallback", () => {
  const n = { merchant_oid: "OID", status: "success", total_amount: "1000" };
  const hash = computeCallbackHash(cfg, n);
  it("doğru hash kabul", () => expect(verifyCallback(cfg, { ...n, hash })).toBe(true));
  it("tutar değiştirilmiş → red", () => expect(verifyCallback(cfg, { ...n, total_amount: "1", hash })).toBe(false));
  it("durum değiştirilmiş → red", () => expect(verifyCallback(cfg, { ...n, status: "failed", hash })).toBe(false));
  it("boş/kısa hash → red (hata fırlatmaz)", () => {
    expect(verifyCallback(cfg, { ...n, hash: "" })).toBe(false);
    expect(verifyCallback(cfg, { ...n, hash: "x" })).toBe(false);
  });
});

describe("decideCallbackAction", () => {
  const ok = (total = "10000") => ({ merchant_oid: "x", status: "success", total_amount: total });
  it("sipariş yok → IGNORE", () => expect(decideCallbackAction(null, ok()).kind).toBe("IGNORE"));
  it("pending + tam tutar → MARK_PAID", () => expect(decideCallbackAction({ status: "pending", total_amount: 100 }, ok()).kind).toBe("MARK_PAID"));
  it("pending + fazla tutar (taksit vade farkı) → MARK_PAID", () =>
    expect(decideCallbackAction({ status: "pending", total_amount: 100 }, ok("10500")).kind).toBe("MARK_PAID"));
  it("pending + eksik tutar → iade bekliyor + iptal", () =>
    expect(decideCallbackAction({ status: "pending", total_amount: 100 }, ok("9999"))).toEqual({ kind: "FLAG_REFUND", reason: "amount_mismatch", cancelOrder: true }));
  it("kuruş yuvarlaması: 99.995 ₺ → 10000 kuruş beklenir", () =>
    expect(decideCallbackAction({ status: "pending", total_amount: "99.995" }, ok("10000")).kind).toBe("MARK_PAID"));
  it("tutar sayı değil → iade bekliyor", () =>
    expect(decideCallbackAction({ status: "pending", total_amount: 100 }, ok("abc")).kind).toBe("FLAG_REFUND"));
  it("iptal edilmiş siparişe ödeme → iade bekliyor, iptal kalır", () =>
    expect(decideCallbackAction({ status: "cancelled", total_amount: 100 }, ok())).toEqual({ kind: "FLAG_REFUND", reason: "paid_after_cancel", cancelOrder: false }));
  it("zaten ödenmiş → IGNORE already_processed", () =>
    expect(decideCallbackAction({ status: "paid", total_amount: 100 }, ok())).toEqual({ kind: "IGNORE", reason: "already_processed" }));
  it("failed + pending → MARK_FAILED; failed + paid → IGNORE", () => {
    expect(decideCallbackAction({ status: "pending", total_amount: 100 }, { ...ok(), status: "failed" }).kind).toBe("MARK_FAILED");
    expect(decideCallbackAction({ status: "paid", total_amount: 100 }, { ...ok(), status: "failed" }).kind).toBe("IGNORE");
  });
  it("bilinmeyen durum → IGNORE", () => expect(decideCallbackAction({ status: "pending", total_amount: 1 }, { ...ok(), status: "weird" }).kind).toBe("IGNORE"));
});

describe("sanitizeEmail", () => {
  it("Türkçe karakterleri çevirir, 100 karakterle sınırlar", () => {
    expect(sanitizeEmail("çağrı@örnek.com")).toBe("cagri@ornek.com");
    expect(sanitizeEmail("a".repeat(150)).length).toBe(100);
  });
});

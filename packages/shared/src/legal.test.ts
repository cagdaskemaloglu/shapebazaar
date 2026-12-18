import { describe, expect, it } from "vitest";
import { DISTANCE_SALES_VERSION, legalAcceptancePayload, parseLegalAcceptance } from "./legal";

describe("parseLegalAcceptance", () => {
  it("güncel sürümle onay geçer", () => {
    expect(parseLegalAcceptance(legalAcceptancePayload())).toEqual({ ok: true, version: DISTANCE_SALES_VERSION });
  });
  it.each([undefined, null, "true", 1, {}, { accepted: "true", version: DISTANCE_SALES_VERSION }, { accepted: false, version: DISTANCE_SALES_VERSION }])(
    "onay yoksa reddeder: %j", (input) => {
      expect(parseLegalAcceptance(input)).toEqual({ ok: false, code: "LEGAL_NOT_ACCEPTED" });
    });
  it("eski ya da uydurma sürüm reddedilir", () => {
    expect(parseLegalAcceptance({ accepted: true, version: "2020-01-01" })).toEqual({ ok: false, code: "LEGAL_VERSION_CHANGED" });
    expect(parseLegalAcceptance({ accepted: true })).toEqual({ ok: false, code: "LEGAL_VERSION_CHANGED" });
  });
});

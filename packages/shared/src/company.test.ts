import { describe, expect, it } from "vitest";
import { COMPANY_INFO, companyLegalValues, fillPlaceholders, missingCompanyFields } from "./company";

describe("şirket bilgileri", () => {
  it("eksik alanlar dilin yer tutucusuyla gösterilir", () => {
    const empty = { ...COMPANY_INFO, legalName: null, address: " ", taxId: null, phone: null };
    expect(companyLegalValues("tr", empty)).toMatchObject({ companyName: "[ŞİRKET ÜNVANI]", companyAddress: "[ŞİRKET ADRESİ]" });
    expect(companyLegalValues("en", empty)).toMatchObject({ companyName: "[COMPANY NAME]", companyPhone: "[PHONE]" });
    expect(missingCompanyFields(empty)).toEqual(["legalName", "address", "taxId", "phone"]);
  });
  it("girilen değerler metne geçer, bölge dile göre", () => {
    const full = { ...COMPANY_INFO, legalName: "Örnek A.Ş.", address: "İstanbul", taxId: "0123456789", phone: "+90 212 000 00 00" };
    expect(companyLegalValues("en", full)).toMatchObject({ companyName: "Örnek A.Ş.", dataRegion: COMPANY_INFO.dataRegion.en });
    expect(missingCompanyFields(full)).toEqual([]);
  });
  it("fillPlaceholders yalnız bilinen adları değiştirir", () => {
    expect(fillPlaceholders("{companyName}, {x}", { companyName: "A" })).toBe("A, {x}");
  });
});

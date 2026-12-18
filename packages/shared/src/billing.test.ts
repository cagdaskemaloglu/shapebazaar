import { describe, it, expect } from "vitest";
import { isValidVkn, isValidTckn, parseBilling } from "./billing";

/** Algoritmayla kontrol basamağı üretir (testte geçerli VKN elde etmek için) */
function withVknCheck(nine: string): string {
  for (let c = 0; c <= 9; c++) if (isValidVkn(nine + c)) return nine + c;
  throw new Error("kontrol basamağı bulunamadı");
}

describe("isValidTckn", () => {
  it("bilinen geçerli test numarası", () => expect(isValidTckn("10000000146")).toBe(true));
  it("son hane bozuk → geçersiz", () => expect(isValidTckn("10000000147")).toBe(false));
  it("0 ile başlayan / kısa → geçersiz", () => {
    expect(isValidTckn("01234567890")).toBe(false);
    expect(isValidTckn("1234567890")).toBe(false);
  });
});

describe("isValidVkn", () => {
  it("her 9 haneli önek için tam bir kontrol basamağı vardır", () => {
    for (const nine of ["123456789", "000000001", "987654321", "555555555"]) {
      const v = withVknCheck(nine);
      const valid = [...Array(10).keys()].filter((c) => isValidVkn(nine + c));
      expect(valid).toEqual([Number(v[9])]);
    }
  });
  it("tek hane değişirse geçersiz", () => {
    const v = withVknCheck("123456789");
    const broken = (Number(v[3]) + 1) % 10;
    expect(isValidVkn(v.slice(0, 3) + broken + v.slice(4))).toBe(false);
  });
  it("sık kullanılan örnek VKN geçerli", () => expect(isValidVkn("1234567890")).toBe(true));
  it("biçim dışı → geçersiz", () => {
    expect(isValidVkn("12345")).toBe(false);
    expect(isValidVkn("12345678ab")).toBe(false);
  });
});

describe("parseBilling", () => {
  const vkn = withVknCheck("123456789");
  it("yoksa / bireyselse bireysel", () => {
    expect(parseBilling(undefined)).toEqual({ ok: true, value: { type: "individual" } });
    expect(parseBilling({ type: "individual", companyName: "x" })).toEqual({ ok: true, value: { type: "individual" } });
  });
  it("kurumsal: boşluklar temizlenir, VKN rakamlara indirgenir", () => {
    const r = parseBilling({ type: "corporate", companyName: "  Acme   Ltd. Şti. ", taxId: `${vkn.slice(0, 3)} ${vkn.slice(3)}`, taxOffice: " Kadıköy " });
    expect(r).toEqual({ ok: true, value: { type: "corporate", companyName: "Acme Ltd. Şti.", taxId: vkn, taxOffice: "Kadıköy" } });
  });
  it("şahıs şirketi TCKN ile", () => {
    expect(parseBilling({ type: "corporate", companyName: "Ali Veli", taxId: "10000000146", taxOffice: "Konak" }).ok).toBe(true);
  });
  it.each([
    [{ companyName: "A" }, "companyName"],
    [{ taxId: "1234567891" }, "taxId"],
    [{ taxOffice: "" }, "taxOffice"],
  ])("geçersiz %j → %s", (patch, field) => {
    const r = parseBilling({ type: "corporate", companyName: "Acme", taxId: vkn, taxOffice: "Kadıköy", ...patch });
    expect(r).toMatchObject({ ok: false, field });
  });
});

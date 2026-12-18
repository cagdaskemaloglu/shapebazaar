import { describe, it, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { extract3mfModelXml } from "./zip3mf";

const XML = '<?xml version="1.0"?><model><resources/></model>';

describe("extract3mfModelXml", () => {
  it("3D/*.model dosyasını açar", () => {
    const zip = zipSync({
      "[Content_Types].xml": strToU8("<Types/>"),
      "3D/3dmodel.model": strToU8(XML),
    });
    expect(extract3mfModelXml(zip)).toBe(XML);
  });

  it("model dosyası yoksa INVALID_3MF", () => {
    const zip = zipSync({ "other.txt": strToU8("x") });
    expect(() => extract3mfModelXml(zip)).toThrow("INVALID_3MF");
  });

  it("zip değilse INVALID_3MF", () => {
    expect(() => extract3mfModelXml(new Uint8Array([1, 2, 3, 4, 5]))).toThrow("INVALID_3MF");
  });

  it("açılmış boyut sınırı aşılırsa FILE_TOO_LARGE (zip bombası)", () => {
    const big = new Uint8Array(8 * 1024 * 1024); // sıfırlar: çok iyi sıkışır
    const zip = zipSync({ "3D/3dmodel.model": big }, { level: 9 });
    expect(zip.length).toBeLessThan(100 * 1024);
    expect(() => extract3mfModelXml(zip, 1024 * 1024)).toThrow("FILE_TOO_LARGE");
  });

  it("başlıktaki boyut yalan söylese de akış sırasında durur", () => {
    const big = new Uint8Array(8 * 1024 * 1024);
    const zip = zipSync({ "3D/3dmodel.model": big }, { level: 9 });
    // Yerel başlık (offset 22) ve merkezi dizindeki açılmış boyutu 10 bayt olarak değiştir
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    dv.setUint32(22, 10, true);
    for (let i = zip.length - 22; i >= 0; i--) {
      if (dv.getUint32(i, true) === 0x02014b50) { dv.setUint32(i + 24, 10, true); break; }
    }
    expect(() => extract3mfModelXml(zip, 1024 * 1024)).toThrow(/FILE_TOO_LARGE|INVALID_3MF/);
  });
});

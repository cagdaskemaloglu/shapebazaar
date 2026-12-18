import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safeRedirect";

const fb = "/tr/dashboard";

describe("safeNextPath", () => {
  it("site içi yolları kabul eder", () => {
    expect(safeNextPath("/tr/models/abc", fb)).toBe("/tr/models/abc");
    expect(safeNextPath("/en/catalog?q=vase&cart=open", fb)).toBe("/en/catalog?q=vase&cart=open");
  });
  it("boş/eksik değerde varsayılana döner", () => {
    expect(safeNextPath(null, fb)).toBe(fb);
    expect(safeNextPath(undefined, fb)).toBe(fb);
    expect(safeNextPath("", fb)).toBe(fb);
  });
  it("başka siteye yönlendirmeyi reddeder", () => {
    for (const bad of ["https://kotu.com", "//kotu.com", "/\\kotu.com", "\\\\kotu.com", "@kotu.com", "kotu.com", "/%0a//x", "/\n/kotu.com", "javascript:alert(1)"]) {
      const out = safeNextPath(bad, fb);
      expect(out === fb || (out.startsWith("/") && !out.startsWith("//"))).toBe(true);
      expect(new URL(`https://www.shapebazaar.com${out}`).host).toBe("www.shapebazaar.com");
    }
  });
});

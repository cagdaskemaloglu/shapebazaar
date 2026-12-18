import { describe, expect, it } from "vitest";
import { canViewModelFile } from "./index";

const designer = "11111111-1111-1111-1111-111111111111";
const other = "22222222-2222-2222-2222-222222222222";

describe("canViewModelFile", () => {
  it("yayındaki model herkese (girişsiz dahil) açık", () => {
    expect(canViewModelFile({ isPublished: true, designerId: designer, userId: null, isAdmin: false })).toBe(true);
  });
  it("yayında olmayan model girişsiz kullanıcıya kapalı", () => {
    expect(canViewModelFile({ isPublished: false, designerId: designer, userId: null, isAdmin: false })).toBe(false);
  });
  it("yayında olmayan model başka kullanıcıya kapalı", () => {
    expect(canViewModelFile({ isPublished: false, designerId: designer, userId: other, isAdmin: false })).toBe(false);
  });
  it("yayında olmayan model sahibine ve admin'e açık", () => {
    expect(canViewModelFile({ isPublished: false, designerId: designer, userId: designer, isAdmin: false })).toBe(true);
    expect(canViewModelFile({ isPublished: false, designerId: designer, userId: other, isAdmin: true })).toBe(true);
  });
  it("tasarımcısı silinmiş (null) yayında olmayan model yalnız admin'e açık", () => {
    expect(canViewModelFile({ isPublished: false, designerId: null, userId: null, isAdmin: false })).toBe(false);
    expect(canViewModelFile({ isPublished: false, designerId: null, userId: other, isAdmin: false })).toBe(false);
  });
});

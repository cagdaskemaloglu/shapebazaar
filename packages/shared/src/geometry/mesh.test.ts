import { describe, it, expect } from "vitest";
import {
  parseStl, parseObj, parse3mfModelXml, computeMeshStats, estimateWeightGrams, MeshParseError,
} from "./mesh";

/** a×b×c mm kutu, dışa dönük 12 üçgen */
function box(a: number, b: number, c: number): number[][] {
  const v = [[0,0,0],[a,0,0],[a,b,0],[0,b,0],[0,0,c],[a,0,c],[a,b,c],[0,b,c]];
  const f = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
  return f.map((t) => t.flatMap((i) => v[i]));
}
function binaryStl(tris: number[][]): Uint8Array {
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const dv = new DataView(buf);
  new Uint8Array(buf).set(new TextEncoder().encode("solid but actually binary"), 0);
  dv.setUint32(80, tris.length, true);
  tris.forEach((t, i) => t.forEach((n, k) => dv.setFloat32(84 + i * 50 + 12 + k * 4, n, true)));
  return new Uint8Array(buf);
}
function asciiStl(tris: number[][]): string {
  return "solid x\n" + tris.map((t) =>
    ` facet normal 0 0 0\n  outer loop\n${[0, 3, 6].map((o) => `   vertex ${t[o]} ${t[o + 1]} ${t[o + 2]}`).join("\n")}\n  endloop\n endfacet`).join("\n") + "\nendsolid x\n";
}

describe("STL", () => {
  it("ikili ('solid' ile başlasa da) — 10×20×30 kutu: ölçü ve hacim", () => {
    const s = computeMeshStats(parseStl(binaryStl(box(10, 20, 30))));
    expect(s).toMatchObject({ triangles: 12, x: 10, y: 20, z: 30 });
    expect(s.volumeCm3).toBeCloseTo(6, 6);
  });
  it("ASCII", () => {
    const s = computeMeshStats(parseStl(new TextEncoder().encode(asciiStl(box(10, 10, 10)))));
    expect(s.volumeCm3).toBeCloseTo(1, 6);
  });
  it("bozuk dosya reddedilir", () => {
    expect(() => parseStl(new TextEncoder().encode("merhaba"))).toThrow(MeshParseError);
  });
});

describe("OBJ", () => {
  it("dörtgen yüzler üçgenlenir, negatif indis desteklenir", () => {
    const obj = [
      "v 0 0 0", "v 10 0 0", "v 10 10 0", "v 0 10 0", "v 0 0 10", "v 10 0 10", "v 10 10 10", "v 0 10 10",
      "f 1 4 3 2", "f 5 6 7 8", "f 1 2 6 5", "f 2/1 3/1 7/1 6/1", "f 3 4 8 7", "f -4 -8 -5 -1",
    ].join("\n");
    const s = computeMeshStats(parseObj(obj));
    expect(s).toMatchObject({ triangles: 12, x: 10, y: 10, z: 10 });
    expect(s.volumeCm3).toBeCloseTo(1, 6);
  });
});

describe("3MF", () => {
  it("birim dönüştürülür (cm → mm)", () => {
    const xml = `<?xml version="1.0"?><model unit="centimeter" xmlns="x"><resources><object id="1" type="model"><mesh>
      <vertices>${[[0,0,0],[1,0,0],[1,2,0],[0,2,0],[0,0,3],[1,0,3],[1,2,3],[0,2,3]].map(([x,y,z]) => `<vertex x="${x}" y="${y}" z="${z}" />`).join("")}</vertices>
      <triangles>${[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]].map(([a,b,c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join("")}</triangles>
    </mesh></object></resources></model>`;
    const s = computeMeshStats(parse3mfModelXml(xml));
    expect(s).toMatchObject({ x: 10, y: 20, z: 30 });
    expect(s.volumeCm3).toBeCloseTo(6, 6);
  });
  it("geçersiz indis reddedilir", () => {
    expect(() => parse3mfModelXml(`<model><mesh><vertices><vertex x="0" y="0" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></model>`)).toThrow(MeshParseError);
  });
});

describe("yönelim ve ağırlık", () => {
  it("X ekseninde 90° döndürme Y ve Z'yi yer değiştirir; hacim değişmez", () => {
    const tri = box(10, 20, 30).flat();
    const s = computeMeshStats(tri, { x: Math.PI / 2, y: 0, z: 0 });
    expect(s).toMatchObject({ x: 10, y: 30, z: 20 });
    expect(s.volumeCm3).toBeCloseTo(6, 6);
    const s2 = computeMeshStats(tri, { x: 0, y: 0, z: Math.PI / 2 });
    expect(s2).toMatchObject({ x: 20, y: 10, z: 30 });
  });
  it("tahmini ağırlık: hacim × yoğunluk × standart doluluk", () => {
    expect(estimateWeightGrams(100, "PLA")).toBe(Math.round(100 * 1.24 * 0.45));
    expect(estimateWeightGrams(0.001)).toBe(1);
  });
});

// Çeviri dosyalarında TR ve EN anahtarlarının birebir aynı olduğunu denetler (CLAUDE.md altın kural 8).
// Kullanım: node scripts/check-i18n.mjs   (fark varsa listeler ve 1 ile çıkar)
import { readFileSync } from "node:fs";

const PAIRS = [
  ["apps/web/messages/tr.json", "apps/web/messages/en.json"],
  ["apps/mobile/lib/i18n/locales/tr.json", "apps/mobile/lib/i18n/locales/en.json"],
];

function keys(obj, prefix = "") {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" && !Array.isArray(v) ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]
  );
}

let failed = false;
for (const [a, b] of PAIRS) {
  const ka = new Set(keys(JSON.parse(readFileSync(a, "utf8"))));
  const kb = new Set(keys(JSON.parse(readFileSync(b, "utf8"))));
  const onlyA = [...ka].filter((k) => !kb.has(k));
  const onlyB = [...kb].filter((k) => !ka.has(k));
  if (onlyA.length || onlyB.length) {
    failed = true;
    console.error(`✗ ${a} ↔ ${b}`);
    for (const k of onlyA) console.error(`  yalnız ${a}: ${k}`);
    for (const k of onlyB) console.error(`  yalnız ${b}: ${k}`);
  } else {
    console.log(`✓ ${a} ↔ ${b} (${ka.size} anahtar)`);
  }
}
process.exit(failed ? 1 : 0);

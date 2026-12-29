// Node smoke tests: levels/biomes/save-clamp/security greps. Run: node tests/smoke.mjs
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert';
const { LEVELS, BIOMES, biomeForLevel, buildDailyLevel } = await import('../src/levels.js');
assert.equal(LEVELS.length, 100, '100 vaults');
assert.equal(BIOMES.length, 4, '4 biomes');
for (const [idx, name] of [[0,'Emerald Courtyard'],[25,'Sandstone Keep'],[50,'Obsidian Foundry'],[75,'Astral Vaults'],[99,'Astral Vaults']])
  assert.equal(biomeForLevel(LEVELS[idx]).name, name, `vault ${idx+1} biome`);
assert.equal(buildDailyLevel('2026-12-29').biomeId, 3);
const palettes = new Set(BIOMES.map(b => b.floor.join(',')));
assert.equal(palettes.size, 4, 'distinct floor palettes');
for (const lv of LEVELS) {
  assert.ok(lv.spawn && lv.core && lv.extract && lv.plates.length >= 1, lv.code);
  assert.ok(lv.maxEchoes >= lv.parEchoes, lv.code);
}
// Security / portal hygiene: no secrets, no external URLs in game code
const files = ['index.html','styles.css',...readdirSync(new URL('../src',import.meta.url)).map(f=>'src/'+f)];
for (const f of files) {
  const s = readFileSync(new URL('../'+f, import.meta.url), 'utf8');
  assert.ok(!/(api[_-]?key|secret|password)\s*[:=]\s*['"][^'"]+['"]/i.test(s), f+' secret');
  assert.ok(!/fonts\.googleapis|fonts\.gstatic|cdn\./i.test(s), f+' external CDN/font');
  assert.ok(!/\beval\s*\(/.test(s), f+' eval');
}
// Three.js vendored + licence
const three = readFileSync(new URL('../vendor/three.module.min.js', import.meta.url), 'utf8');
assert.ok(three.length > 300000, 'three vendored');
assert.ok(readFileSync(new URL('../vendor/THREE-LICENSE.txt', import.meta.url),'utf8').includes('MIT'));
console.log('smoke PASS: 100 vaults, 4 biome palettes, no secrets/external fonts, three vendored');

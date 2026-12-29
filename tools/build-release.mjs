// Minified portal release build: dist/echo-heist/ + dist/echo-heist.zip
// Zero dependencies. Conservative minify: strip comments/blank lines only
// (no identifier mangling -> no breakage risk), vendor Three.js already minified.
// Honest limit: client code can never be 100% hidden; portal builds rely on
// portal SDK ad serving, no secrets/keys are shipped.
import { cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const root = new URL('..', import.meta.url).pathname;
const out = join(root, 'dist/echo-heist');
rmSync(join(root, 'dist'), { recursive: true, force: true });
mkdirSync(join(out, 'src'), { recursive: true });
mkdirSync(join(out, 'vendor'), { recursive: true });
function minify(src, isCss) {
  let s = src.replace(/\/\*[\s\S]*?\*\//g, '');
  if (!isCss) s = s.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  return s.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim()).join('\n') + '\n';
}
writeFileSync(join(out, 'index.html'), minify(readFileSync(join(root, 'index.html'), 'utf8'), true));
writeFileSync(join(out, 'styles.css'), minify(readFileSync(join(root, 'styles.css'), 'utf8'), true));
for (const f of readdirSync(join(root, 'src'))) {
  if (f.endsWith('.js')) writeFileSync(join(out, 'src', f), minify(readFileSync(join(root, 'src', f), 'utf8'), false));
}
for (const f of readdirSync(join(root, 'vendor'))) cpSync(join(root, 'vendor', f), join(out, 'vendor', f));
let total = 0, files = 0;
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f);
  if (statSync(p).isDirectory()) walk(p); else { total += statSync(p).size; files++; } } })(out);
try { execFileSync('zip', ['-qr', join(root, 'dist/echo-heist.zip'), '.'], { cwd: out }); } catch { console.log('zip CLI unavailable, dist folder only'); }
let zipSize = 0; try { zipSize = statSync(join(root, 'dist/echo-heist.zip')).size; } catch {}
console.log(JSON.stringify({ files, extractedKB: Math.round(total / 1024), zipKB: Math.round(zipSize / 1024),
  pokiGuidance: 'initial<=5MB total<=8MB', crazyGames: 'initial<=50MB total<=250MB files<=1500',
  itch: 'extracted<=500MB files<=1000' }, null, 1));

// Lässt die Web-Version Partien vorspielen, die die Godot-Regeln nachspielen müssen (test/regeln.gd).
// Aufruf im Hauptordner: node godot/test/partien.mjs            schreibt regeln/bretter.json, spiele.json, texte.json und test/partien.json
//                        node godot/test/partien.mjs --pruefen  prüft nur, ob die Dateien noch zur Web-Version passen
//                        node godot/test/partien.mjs --voll=DIR schreibt zusätzlich jeden Spielstand (zur Fehlersuche)
//                        node godot/test/partien.mjs --voll=DIR --mehr=60:9 schreibt nur nach DIR: 60 andere Partien, Startwerte ab 9000
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const godot = join(dirname(fileURLToPath(import.meta.url)), '..');
const vite = await createServer({ root: join(godot, '..'), configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { bretter, spiele, texte, partien } = await vite.ssrLoadModule('/godot/test/partien.ts');
const voll = process.argv.find((a) => a.startsWith('--voll='))?.slice(7);
const out = { 'regeln/bretter.json': bretter(), 'regeln/spiele.json': spiele(), 'regeln/texte.json': texte() };
const mehr = process.argv.find((a) => a.startsWith('--mehr='))?.slice(7).split(':').map(Number);
const games = partien(!!voll, mehr);
if (voll) {
  mkdirSync(voll, { recursive: true });
  games.forEach((g, i) => writeFileSync(join(voll, `${i}.txt`), g.full.join('\n')));
}
const text = '[\n' + games.map(({ full, ...g }) => JSON.stringify(g)).join(',\n') + '\n]\n';
out['test/partien.json'] = text;
if (voll) writeFileSync(join(voll, 'partien.json'), text);
await vite.close();
if (mehr) process.exit();
let alt = 0;
for (const [f, text] of Object.entries(out)) {
  const p = join(godot, f);
  if (!process.argv.includes('--pruefen')) writeFileSync(p, text);
  else if (!existsSync(p) || readFileSync(p, 'utf8') !== text) alt++, console.log(`FEHLER: ${f} passt nicht mehr zur Web-Version (node godot/test/partien.mjs)`);
}
if (process.argv.includes('--pruefen') && !alt) console.log('Regeldaten: alles gut');
else if (!alt) for (const [f, t] of Object.entries(out)) console.log(f, Math.round(t.length / 1024), 'KB');
if (alt) process.exitCode = 1;

// Lässt die Web-Version Minispiel-Runden vorspielen, die Godot nachrechnen muss (test/spiele.gd).
// Aufruf im Hauptordner: node godot/test/spiele.mjs            schreibt test/spiele.json
//                        node godot/test/spiele.mjs --pruefen  prüft nur, ob die Datei noch zur Web-Version passt
//                        node godot/test/spiele.mjs --nur=mole --nach=DATEI  ein Spiel, jeder Schritt (zur Fehlersuche)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const godot = join(dirname(fileURLToPath(import.meta.url)), '..');
const vite = await createServer({ root: join(godot, '..'), configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { runden } = await vite.ssrLoadModule('/godot/test/spiele.ts');
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const slots = Object.fromEntries(JSON.parse(readFileSync(join(godot, 'regeln/spiele.json'), 'utf8')).map((m) => [m.id, m.slots]));
const list = runden(slots, arg('nur'), !!arg('nach'));
const short = (_, v) => (typeof v === 'number' && !Number.isInteger(v) && !arg('nach') ? Number(v.toPrecision(9)) : v);
const text = '[\n' + list.map((g) => JSON.stringify(g, short)).join(',\n') + '\n]\n';
await vite.close();
const p = arg('nach') ?? join(godot, 'test/spiele.json');
if (!process.argv.includes('--pruefen')) writeFileSync(p, text), console.log(p, Math.round(text.length / 1024), 'KB,', list.length, 'Runden');
else if (existsSync(p) && readFileSync(p, 'utf8') === text) console.log('Spieldaten: alles gut');
else console.log('FEHLER: test/spiele.json passt nicht mehr zur Web-Version (node godot/test/spiele.mjs)'), (process.exitCode = 1);

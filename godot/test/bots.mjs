// Schreibt test/bots.json (Runden der Web-Bots zum Nachrechnen, dazu die Ergebnistexte). Aufruf: node godot/test/bots.mjs [--pruefen]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const godot = join(dirname(fileURLToPath(import.meta.url)), '..');
const vite = await createServer({ root: join(godot, '..'), configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { runden, texte } = await vite.ssrLoadModule('/godot/test/bots.ts');
const text = '[\n' + [...runden(), { texte: texte() }].map((g) => JSON.stringify(g)).join(',\n') + '\n]\n';
await vite.close();
const p = join(godot, 'test/bots.json');
if (!process.argv.includes('--pruefen')) writeFileSync(p, text), console.log(p, Math.round(text.length / 1024), 'KB');
else if (readFileSync(p, 'utf8') === text) console.log('Bots: alles gut');
else console.log('FEHLER: test/bots.json passt nicht mehr zur Web-Version (node godot/test/bots.mjs)'), (process.exitCode = 1);

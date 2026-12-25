// Holt die kleinen Bilder der Web-Version (Köpfe, Souvenirs, Pokale, Zeichen) nach godot/art/bild/.
// Aufruf im Hauptordner: node godot/werkzeug/bilder.mjs
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const from = join(root, 'src/art/img');
const to = join(root, 'godot/art/bild');
/** Nur Spiele, die schon umgezogen sind */
const GAMES = ['hockey', 'ice', 'disc'];
mkdirSync(to, { recursive: true });
for (const f of readdirSync(from))
  if (/^(bonus|cheer|fig|head|item|cup|board)/.test(f) || GAMES.some((g) => f === `game_${g}.webp`)) copyFileSync(join(from, f), join(to, f));
const vite = await createServer({ root, configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { ICON } = await vite.ssrLoadModule('/src/ui/icons.ts');
const { STEPS, stepsHtml } = await vite.ssrLoadModule('/src/ui/rules.ts');
const save = (name, svg) => writeFileSync(join(to, name + '.svg'), svg.replace(/ (width|height|aria-[a-z]+)="[^"]*"(?=[^>]*viewBox|[^>]*>)/, '').replace(/<svg[^>]*>/, '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24">') + '\n');
for (const [k, v] of Object.entries(ICON)) if (k !== 'music') save('z_' + k, v);
// Die Zeichen der Regeln stehen in den fertigen Zeilen
for (const [g, steps] of Object.entries(STEPS)) [...stepsHtml(g).matchAll(/<svg.*?<\/svg>/gs)].forEach((m, i) => save('r_' + steps[i][0], m[0]));
await vite.close();
process.exit(0);

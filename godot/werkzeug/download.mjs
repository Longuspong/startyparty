// Legt die Android-App mit der Seite /download nach public/download. Aufruf (macht app.sh): node godot/werkzeug/download.mjs <App.apk>
// stand.json liest die App selbst, um zu merken, dass es etwas Neues gibt (aktuell.gd)
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(here + f, 'utf8');
const to = here + '../public/download/';
mkdirSync(to, { recursive: true });

const version = Number(read('project.godot').match(/config\/version="(\d+)"/)[1]);
const presets = read('export_presets.cfg');
if (!presets.includes(`version/code=${version}\n`) || !presets.includes(`version/name="${version}"`)) throw new Error('Version in project.godot und export_presets.cfg ist verschieden');

const app = readFileSync(process.argv[2]);
const neu = read('werkzeug/web/neu.txt').split('\n').filter(Boolean);
const today = new Date();
writeFileSync(to + 'StartyParty.apk', app);
writeFileSync(to + 'stand.json', JSON.stringify({ version, groesse: app.length, sha256: createHash('sha256').update(app).digest('hex'), datum: today.toISOString().slice(0, 10), neu }, null, 2) + '\n');

const safe = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const games = JSON.parse(read('regeln/spiele.json'));
const show = ['ice', 'pass', 'golf', 'hockey', 'snake', 'cross', 'decoy', 'mole', 'curling', 'seesaw', 'memory', 'tower'].map((id) => games.find((g) => g.id === id));
const fill = {
  VERSION: version,
  DATUM: today.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' }),
  ZAHL: games.length,
  MB: Math.round(app.length / 1e6),
  NEU: neu.map((n) => `<li>${safe(n)}</li>`).join(''),
  SPIELE: show.map((g) => `<figure><img src="/download/game_${g.id}.webp" width="720" height="436" alt="" loading="lazy"><figcaption>${safe(g.name)}</figcaption></figure>`).join(''),
};
writeFileSync(to + 'index.html', read('werkzeug/web/index.html').replace(/\{\{(\w+)\}\}/g, (_, k) => fill[k]));
copyFileSync(here + 'werkzeug/web/held.webp', to + 'held.webp');
for (const f of ['kopf', 'text']) copyFileSync(here + `art/${f}.woff2`, to + f + '.woff2');
for (const g of show) copyFileSync(here + `art/bild/game_${g.id}.webp`, to + `game_${g.id}.webp`);
console.log(`/download: Version ${version}, ${fill.MB} MB`);

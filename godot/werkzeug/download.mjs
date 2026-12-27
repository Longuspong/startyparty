// Baut die Seite /download nach public/download. Aufruf (macht webexport.sh): node godot/werkzeug/download.mjs
// Die App selbst liegt unter GitHub Releases, vercel.json leitet /download/StartyParty.apk und /download/stand.json dorthin um
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(here + f, 'utf8');
const to = here + '../public/download/';
mkdirSync(to, { recursive: true });

const safe = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const games = JSON.parse(read('regeln/spiele.json'));
const show = ['ice', 'pass', 'golf', 'hockey', 'snake', 'cross', 'decoy', 'mole', 'curling', 'lamp', 'memory', 'tower'].map((id) => games.find((g) => g.id === id));
const fill = {
  VERSION: read('project.godot').match(/config\/version="(\d+)"/)[1],
  ZAHL: games.length,
  NEU: read('werkzeug/web/neu.txt').split('\n').filter(Boolean).map((n) => `<li>${safe(n)}</li>`).join(''),
  SPIELE: show.map((g) => `<figure><img src="/download/game_${g.id}.webp" width="720" height="436" alt="" loading="lazy"><figcaption>${safe(g.name)}</figcaption></figure>`).join(''),
};
writeFileSync(to + 'index.html', read('werkzeug/web/index.html').replace(/\{\{(\w+)\}\}/g, (_, k) => fill[k]));
copyFileSync(here + 'werkzeug/web/held.webp', to + 'held.webp');
for (const f of ['kopf', 'text']) copyFileSync(here + `art/${f}.woff2`, to + f + '.woff2');
// Titelbilder von Spielen, die hier nicht mehr gezeigt werden, wegräumen
for (const f of readdirSync(to)) if (/^game_\w+\.webp$/.test(f) && !show.some((g) => f === `game_${g.id}.webp`)) rmSync(to + f);
for (const g of show) copyFileSync(here + `art/bild/game_${g.id}.webp`, to + `game_${g.id}.webp`);
console.log(`/download: Version ${fill.VERSION}`);

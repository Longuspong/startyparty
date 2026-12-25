// Holt Bretter, Wahrzeichen und Figurenteile aus der Web-Version nach godot/art/welt/.
// Aufruf im Hauptordner: GODOT=/pfad/zu/godot node godot/werkzeug/modelle.mjs [--kulissen]
// Mit --kulissen nur das Drumherum der Minispiele (art/welt/um_*.scn, vor_*.scn).
// Nötig nur, wenn sich in src/three/ oder an den Brettern etwas ändert. Braucht Chromium (playwright).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'modelle-'));
const vite = await createServer({ root: join(here, '../..'), configFile: false, logLevel: 'error', server: { port: 5199, hmr: false, watch: null } });
await vite.listen();
const url = `http://localhost:${vite.config.server.port}`;
const b = await chromium.launch();
const p = await b.newPage();
p.on('pageerror', (e) => console.log('FEHLER', e.message));
p.on('console', (m) => m.type() === 'error' && console.log(m.text()));
await p.route('**/leer', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title>' }));
await p.goto(url + '/leer');
const SIZE = 1024;
const nur = process.argv.includes('--kulissen');
const pieces = await p.evaluate(async (nur) => {
  const m = await import('/godot/werkzeug/modelle.ts');
  return { ...(nur ? {} : m.pieces()), ...(await m.scenery()) };
}, nur);
writeFileSync(join(tmp, 'teile.json'), JSON.stringify(pieces));
const ids = nur ? [] : await p.evaluate(async () => (await import('/godot/werkzeug/modelle.ts')).ids);
for (const id of ids) {
  const r = await p.evaluate(
    async ([id, size]) => {
      const { px, ...d } = (await import('/godot/werkzeug/modelle.ts')).board(id, size);
      let s = '';
      for (let i = 0; i < px.length; i += 8192) s += String.fromCharCode(...px.subarray(i, i + 8192));
      return { d, px: btoa(s) };
    },
    [id, SIZE],
  );
  writeFileSync(join(tmp, `brett_${id}.json`), JSON.stringify(r.d));
  writeFileSync(join(tmp, `brett_${id}.rgba`), Buffer.from(r.px, 'base64'));
}
await b.close();
await vite.close();
const g = spawnSync(process.env.GODOT ?? 'godot', ['--headless', '--path', join(here, '..'), '--script', 'res://werkzeug/backen.gd', '--', tmp], { encoding: 'utf8' });
console.log((g.stdout + g.stderr).split('\n').filter((l) => /ERROR|FEHLER|KB|at:/.test(l)).join('\n'));
if (process.argv.includes('--behalten')) console.log(tmp);
else rmSync(tmp, { recursive: true });
process.exit(0);

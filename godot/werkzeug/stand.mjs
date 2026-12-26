// Schreibt neben die App stand.json (liest aktuell.gd) und neues.md (Text fürs Release). Aufruf (macht app.sh): node godot/werkzeug/stand.mjs <App.apk>
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const to = dirname(process.argv[2]) + '/';
const version = Number(read('project.godot').match(/config\/version="(\d+)"/)[1]);
const presets = read('export_presets.cfg');
if (!presets.includes(`version/code=${version}\n`) || !presets.includes(`version/name="${version}"`)) throw new Error('Version in project.godot und export_presets.cfg ist verschieden');

const app = readFileSync(process.argv[2]);
const neu = read('werkzeug/web/neu.txt').split('\n').filter(Boolean);
// Bis Version 20 rollt das Fenster „Aktualisieren“ nicht: Mit mehr Text liegt dort der Knopf zum Laden außerhalb des Bildschirms
if (neu.length > 4 || neu.some((n) => n.length > 52)) throw new Error('werkzeug/web/neu.txt: höchstens vier Zeilen mit je 52 Zeichen');
writeFileSync(to + 'stand.json', JSON.stringify({ version, groesse: app.length, sha256: createHash('sha256').update(app).digest('hex'), datum: new Date().toISOString().slice(0, 10), neu }, null, 2) + '\n');
writeFileSync(to + 'neues.md', `${neu.map((n) => `- ${n}\n`).join('')}\nFür Android \`StartyParty.apk\` laden und über die alte Version installieren. In der App geht es auch unter Einstellungen, „Aktualisieren“.\n`);
console.log(`Version ${version}, ${Math.round(app.length / 1e6)} MB`);

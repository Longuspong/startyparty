// Kleine Webseite zum Prüfen von aktuell.gd, Port 9100: /neu/ hat eine neuere App, /alt/ die alte, /kaputt/ eine falsche Prüfsumme.
// Die Liste mit Neuem ist absichtlich viel zu lang: Die Knöpfe darunter müssen trotzdem zu sehen sein.
// Wie im Netz geht es über zwei Umleitungen: Webseite (307), GitHub Releases (302), Datei
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
const app = randomBytes(3e6);
const sha256 = createHash('sha256').update(app).digest('hex');
const stand = { neu: { version: 99, sha256 }, alt: { version: 1, sha256 }, kaputt: { version: 99, sha256: '0'.repeat(64) } };
createServer((q, r) => {
  const [, which, what, hop] = q.url.split('/');
  if (!stand[which]) return r.writeHead(404).end();
  if (hop !== 'da') return r.writeHead(hop ? 302 : 307, { location: `http://127.0.0.1:9100/${which}/${what}/${hop ? 'da' : 'weiter'}` }).end();
  if (what === 'stand.json') return r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ...stand[which], groesse: app.length, datum: '2026-12-26', neu: Array.from({ length: 14 }, (_, i) => `Neuigkeit ${i + 1}: ein langer Satz, der auf dem Handy über drei Zeilen läuft, damit die Liste nicht passt`) }));
  r.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-length': app.length });
  // Langsam wie ein echtes Netz
  let at = 0;
  const t = setInterval(() => (at < app.length ? r.write(app.subarray(at, (at += 1e5))) : (clearInterval(t), r.end())), 60);
  r.on('close', () => clearInterval(t));
}).listen(9100, '127.0.0.1');

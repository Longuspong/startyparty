// Kleine Webseite zum Prüfen von aktuell.gd, Port 9100: /neu/ hat eine neuere App, /alt/ die alte, /kaputt/ eine falsche Prüfsumme
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
const app = randomBytes(3e6);
const sha256 = createHash('sha256').update(app).digest('hex');
const stand = { neu: { version: 99, sha256 }, alt: { version: 1, sha256 }, kaputt: { version: 99, sha256: '0'.repeat(64) } };
createServer((q, r) => {
  const [, which, what] = q.url.split('/');
  if (!stand[which]) return r.writeHead(404).end();
  if (what === 'stand.json') return r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ...stand[which], groesse: app.length, datum: '2026-12-26', neu: ['Etwas Neues', 'Noch etwas'] }));
  r.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-length': app.length });
  // Langsam wie ein echtes Netz
  let at = 0;
  const t = setInterval(() => (at < app.length ? r.write(app.subarray(at, (at += 1e5))) : (clearInterval(t), r.end())), 60);
  r.on('close', () => clearInterval(t));
}).listen(9100, '127.0.0.1');

// Prüft api/turn.js, die Vermittlung für mobile Daten. Aufruf im Hauptordner: npm test
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { GET } from '../../api/turn.js';

const real = { fetch: globalThis.fetch, error: console.error };
afterEach(() => {
  globalThis.fetch = real.fetch;
  console.error = real.error;
  delete process.env.TURNIX_API_TOKEN;
});
const req = (site) => new Request('https://x.test/api/turn', { headers: { 'x-real-ip': '203.0.113.7', ...(site ? { 'sec-fetch-site': site } : {}) } });
const ice = async (r) => (await r.json()).iceServers;

test('ohne Schlüssel leere Liste, fremde Seiten abgewiesen', async () => {
  assert.deepEqual(await ice(await GET(req('same-origin'))), []);
  assert.equal((await GET(req('cross-site'))).status, 403);
});

test('mit Schlüssel kommen nur die Zugangsdaten zurück, nie der Schlüssel', async () => {
  process.env.TURNIX_API_TOKEN = 'geheim';
  const list = [{ urls: ['turn:t:3478?transport=udp'], username: 'u', credential: 'c' }];
  let sent;
  globalThis.fetch = async (_, o) => ((sent = o.headers), Response.json({ iceServers: list }));
  const text = await (await GET(req('same-origin'))).text();
  assert.ok(!text.includes('geheim'));
  assert.deepEqual(JSON.parse(text).iceServers, list);
  assert.equal(sent['x-turn-client-ip'], '203.0.113.7');
  assert.equal(sent.authorization, 'Bearer geheim');
});

test('Fehler beim Dienst oder Unsinn als Antwort: leere Liste statt Absturz', async () => {
  process.env.TURNIX_API_TOKEN = 'geheim';
  console.error = () => {};
  // 401: falsches Token, 429: freies Datenvolumen aufgebraucht
  for (const status of [401, 429]) {
    globalThis.fetch = async () => new Response('nein', { status });
    assert.deepEqual(await ice(await GET(req())), []);
  }
  globalThis.fetch = async () => new Response('kein JSON');
  assert.deepEqual(await ice(await GET(req())), []);
  globalThis.fetch = async () => { throw new Error('weg'); };
  assert.deepEqual(await ice(await GET(req())), []);
});

import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error reines JavaScript (läuft als Vercel-Funktion)
import { GET } from '../../api/turn.js';
import { RtDelay } from './delay';
import { cleanIce } from './ice';

describe('Puffer für Echtzeit-Spiele', () => {
  const feed = (d: RtDelay, n: number, late: (k: number) => number, from = 0) => {
    for (let k = from; k < from + n; k++) d.push(k * 33 + late(k), k * 33);
  };
  it('bleibt bei guter Verbindung knapp, wächst bei schwankender und erholt sich wieder', () => {
    const d = new RtDelay();
    feed(d, 200, (k) => (k % 3) * 5);
    expect(d.value).toBe(110);
    feed(d, 200, (k) => (k % 4) * 50, 200);
    expect(d.value).toBeGreaterThan(170);
    expect(d.value).toBeLessThanOrEqual(280);
    feed(d, 400, () => 0, 400);
    expect(d.value).toBe(110);
  });
  it('neues Spiel oder Pause gilt nicht als schlechte Verbindung', () => {
    const d = new RtDelay();
    feed(d, 100, () => 0);
    for (let k = 0; k < 100; k++) d.push(60000 + k * 33, -3000 + k * 33);
    expect(d.value).toBe(110);
  });
});

describe('Vermittlung (TURN)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const req = (site?: string) => new Request('https://x.test/api/turn', { headers: { 'x-real-ip': '203.0.113.7', ...(site ? { 'sec-fetch-site': site } : {}) } });

  it('ohne Schlüssel leere Liste, fremde Seiten abgewiesen', async () => {
    vi.stubEnv('TURNIX_API_TOKEN', '');
    expect(await (await GET(req('same-origin'))).json()).toEqual({ iceServers: [] });
    expect((await GET(req('cross-site'))).status).toBe(403);
  });
  it('mit Schlüssel kommen nur die Zugangsdaten zurück, nie der Schlüssel', async () => {
    vi.stubEnv('TURNIX_API_TOKEN', 'geheim');
    const ice = [{ urls: ['stun:s:3478'] }, { urls: ['turn:t:3478?transport=udp', 'turn:t:53?transport=udp', 'turns:t:443?transport=tcp'], username: 'u', credential: 'c' }];
    const f = vi.fn(async (_u: string, _o: { headers: Record<string, string> }) => Response.json({ iceServers: ice }));
    vi.stubGlobal('fetch', f);
    const text = await (await GET(req('same-origin'))).text();
    expect(text).not.toContain('geheim');
    expect(f.mock.calls[0][1].headers['x-turn-client-ip']).toBe('203.0.113.7');
    expect(f.mock.calls[0][1].headers.authorization).toBe('Bearer geheim');
    // Port 53 sperren Browser
    expect(cleanIce(JSON.parse(text))[1]).toEqual({ urls: ['turn:t:3478?transport=udp', 'turns:t:443?transport=tcp'], username: 'u', credential: 'c' });
  });
  it('Fehler beim Dienst oder Unsinn als Antwort: leere Liste statt Absturz', async () => {
    vi.stubEnv('TURNIX_API_TOKEN', 'geheim');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // 401: falsches Token, 429: freies Datenvolumen aufgebraucht
    for (const status of [401, 429]) {
      vi.stubGlobal('fetch', async () => new Response('nein', { status }));
      expect((await (await GET(req())).json()).iceServers).toEqual([]);
    }
    for (const d of [null, {}, { iceServers: 'x' }, { iceServers: [null, {}, { urls: 'http://x' }] }]) expect(cleanIce(d)).toEqual([]);
  });
});

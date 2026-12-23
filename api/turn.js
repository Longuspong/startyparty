/**
 * Zugangsdaten für die Vermittlung (TURN): Damit klappt die Verbindung auch über mobile Daten,
 * wo sich zwei Handys oft nicht direkt erreichen. Der geheime Schlüssel bleibt auf dem Server,
 * die Handys bekommen nur kurzlebige Zugangsdaten.
 *
 * Auf Vercel als Umgebungsvariablen eintragen: TURN_KEY_ID und TURN_KEY_TOKEN (Cloudflare Realtime TURN).
 * Fehlen sie, kommt eine leere Liste, und das Spiel versucht es wie bisher nur direkt.
 */
const TTL = 24 * 3600;

export async function GET(req) {
  const json = (d, status = 200) => Response.json(d, { status, headers: { 'cache-control': 'no-store' } });
  // Kein echter Schutz, hält aber fremde Webseiten davon ab, die Vermittlung mitzubenutzen
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return json({ iceServers: [] }, 403);
  const { TURN_KEY_ID: id, TURN_KEY_TOKEN: token } = process.env;
  if (!id || !token) return json({ iceServers: [] });
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl: TTL }),
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) {
      console.error('TURN-Zugang abgelehnt', r.status);
      return json({ iceServers: [] }, 502);
    }
    const { iceServers } = await r.json();
    return json({ iceServers: [iceServers].flat().filter(Boolean) });
  } catch (e) {
    console.error('TURN-Dienst nicht erreichbar', e?.name);
    return json({ iceServers: [] }, 502);
  }
}

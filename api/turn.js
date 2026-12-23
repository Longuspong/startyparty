/**
 * Zugangsdaten für die Vermittlung (TURN): Damit klappt die Verbindung auch über mobile Daten,
 * wo sich zwei Handys oft nicht direkt erreichen. Der geheime Schlüssel bleibt auf dem Server,
 * die Handys bekommen nur kurzlebige Zugangsdaten.
 *
 * Auf Vercel als Umgebungsvariable eintragen: TURNIX_API_TOKEN (Projekt-Token von turnix.io).
 * Fehlt sie oder ist das freie Datenvolumen aufgebraucht, kommt eine leere Liste, und das Spiel versucht es wie bisher nur direkt.
 */
const TTL = 24 * 3600;

export async function GET(req) {
  const json = (d, status = 200) => Response.json(d, { status, headers: { 'cache-control': 'no-store' } });
  // Kein echter Schutz, hält aber fremde Webseiten davon ab, die Vermittlung mitzubenutzen
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return json({ iceServers: [] }, 403);
  const token = process.env.TURNIX_API_TOKEN?.trim();
  if (!token) return json({ iceServers: [] });
  try {
    // Adresse des Handys mitgeben: Sonst nimmt Turnix den Standort, der dem Vercel-Server am nächsten ist
    const ip = req.headers.get('x-real-ip');
    const r = await fetch('https://turnix.io/api/v1/credentials/ice', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(ip ? { 'x-turn-client-ip': ip } : {}) },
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

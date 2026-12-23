/** Findet nur die eigene Adresse heraus. Reicht im WLAN, bei mobilen Daten oft nicht. */
const STUN: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const KEEP_MS = 3600_000;

/** Prüft die Antwort von /api/turn; Port 53 sperren Browser, das würde nur Zeit kosten */
export function cleanIce(d: unknown): RTCIceServer[] {
  const list = (d as { iceServers?: unknown } | null)?.iceServers;
  if (!Array.isArray(list)) return [];
  const out: RTCIceServer[] = [];
  for (const s of list as RTCIceServer[]) {
    const urls = [s?.urls].flat().filter((u) => typeof u === 'string' && /^(stun|turns?):/.test(u) && !/:53(\?|$)/.test(u));
    if (urls.length) out.push({ urls, ...(s.username ? { username: String(s.username), credential: String(s.credential) } : {}) });
  }
  return out;
}

let cache: { at: number; list: RTCIceServer[] } | null = null;
/** Gibt es eine Vermittlung für Geräte, die sich nicht direkt erreichen? */
export const hasRelay = () => !!cache?.list.some((s) => [s.urls].flat().some((u) => u.startsWith('turn')));

export async function iceServers(): Promise<RTCIceServer[]> {
  if (!cache || Date.now() - cache.at > KEEP_MS) {
    try {
      const r = await fetch(new URL('/api/turn', location.origin), { signal: AbortSignal.timeout(3500) });
      const list = r.ok ? cleanIce(await r.json()) : [];
      if (list.length) cache = { at: Date.now(), list };
    } catch {
      /* ohne Vermittlung weiter */
    }
  }
  return [...STUN, ...(cache?.list ?? [])];
}

import type { RtEnt, RtSnap } from './types';

/** Der Schnappschuss, der gerade zu sehen ist, ohne Überblenden (für Zustände und Zähler) */
export function rawSnap(buf: { at: number; s: RtSnap }[], t: number): RtSnap | null {
  for (let i = buf.length - 1; i >= 0; i--) if (buf[i].s.t <= t) return buf[i].s;
  return buf[0]?.s ?? null;
}

/**
 * Ruckelfreie Darstellung: Wir zeigen den Zustand von "kurz vorher" und
 * blenden zwischen zwei Schnappschüssen weich über.
 */
export function sampleSnap(buf: { at: number; s: RtSnap }[], delay: number, now = performance.now()): RtSnap | null {
  if (!buf.length) return null;
  // Zeitversatz zwischen Host-Spielzeit und lokaler Uhr (der schnellste Schnappschuss zählt)
  let off = Infinity;
  for (const b of buf) off = Math.min(off, b.at - b.s.t);
  const tt = now - off - delay;
  let a = buf[0];
  let b = buf[buf.length - 1];
  if (tt <= a.s.t) return a.s;
  if (tt >= b.s.t) return b.s;
  for (let i = 0; i < buf.length - 1; i++) {
    if (buf[i].s.t <= tt && buf[i + 1].s.t >= tt) {
      a = buf[i];
      b = buf[i + 1];
      break;
    }
  }
  const k = (tt - a.s.t) / Math.max(1, b.s.t - a.s.t);
  const p: Record<string, RtEnt> = {};
  for (const id of Object.keys(b.s.p)) {
    const e1 = b.s.p[id];
    const e0 = a.s.p[id] ?? e1;
    let da = e1[2] - e0[2];
    da = Math.atan2(Math.sin(da), Math.cos(da));
    p[id] = [e0[0] + (e1[0] - e0[0]) * k, e0[1] + (e1[1] - e0[1]) * k, e0[2] + da * k, e1[3], e1[4]];
  }
  const w = b.s.w.map((v, i) => (a.s.w[i] ?? v) + (v - (a.s.w[i] ?? v)) * k);
  return { t: a.s.t + (b.s.t - a.s.t) * k, p, w };
}
